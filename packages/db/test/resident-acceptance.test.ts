import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { readFile, writeFile, rename } from "node:fs/promises";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { Pool } from "pg";

const root = new URL("../../../", import.meta.url).pathname;
const keepDemoEvent = process.env.BOROUGH_DEMO_MODE === "true";
const connectionString = process.env.MIGRATIONS_DATABASE_URL;
const accountsFile = keepDemoEvent ? process.env.BOROUGH_DEMO_ACCOUNTS_FILE : undefined;
if (keepDemoEvent) {
  const target = connectionString ? new URL(connectionString) : undefined;
  assert.ok(
    target &&
      ["postgres:", "postgresql:"].includes(target.protocol) &&
      ["localhost", "127.0.0.1"].includes(target.hostname) &&
      target.pathname === "/borough_buddy" &&
      !target.search,
    "The demo requires a disposable local borough_buddy database.",
  );
}
const db = new Pool({ connectionString });
const apiPort = process.env.BOROUGH_FIXTURE_API_PORT ?? "4000";
const api = "http://127.0.0.1:" + apiPort;
const mail = "http://127.0.0.1:" + (process.env.BOROUGH_FIXTURE_MAIL_PORT ?? "8025");
const postgresPort = connectionString ? new URL(connectionString).port || "5432" : "5432";
const runtime = {
  ...process.env,
  NODE_ENV: "test",
  GLOBAL_AGENT_ENABLED: "true",
  AUTH_SECRET: "borough-buddy-acceptance-secret-key-2026",
  AUTH_BASE_URL: api,
  CLIENT_ORIGIN: "http://localhost:8081",
  DATABASE_URL: "postgres://borough_api:borough_api@127.0.0.1:" + postgresPort + "/borough_buddy",
  AUTH_DATABASE_URL: "postgres://borough_auth:borough_auth@127.0.0.1:" + postgresPort + "/borough_buddy",
  WORKER_DATABASE_URL: "postgres://borough_worker:borough_worker@127.0.0.1:" + postgresPort + "/borough_buddy",
  AGENT_DATABASE_URL: "postgres://borough_agent:borough_agent@127.0.0.1:" + postgresPort + "/borough_buddy",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: process.env.BOROUGH_FIXTURE_SMTP_PORT ?? "1025",
  API_PORT: apiPort,
  API_HOST: "127.0.0.1",
};
let apiProcess: ReturnType<typeof spawn> | undefined;
let apiOutput = "";
let worker: { send: (...args: any[]) => Promise<any>; stop: (...args: any[]) => Promise<any> } | undefined;

async function waitFor(url: string) {
  const until = Date.now() + 30_000;
  while (Date.now() < until) {
    try { if ((await fetch(url)).ok) return; } catch {}
    await delay(250);
  }
  throw new Error("Timed out waiting for " + url);
}

async function waitForPlannerEvent(buildingId: string, followUpEventId?: string): Promise<string> {
  const until = Date.now() + 30_000;
  while (Date.now() < until) {
    const result = await db.query(
      "select id from events where building_id=$1 and status='draft' and ($2::uuid is null or follow_up_event_id=$2) order by created_at desc limit 1",
      [buildingId, followUpEventId ?? null],
    );
    if (result.rows[0]?.id) return String(result.rows[0].id);
    await delay(250);
  }
  throw new Error("Timed out waiting for a coordinator proposal");
}

async function otp(email: string): Promise<string> {
  const until = Date.now() + 15_000;
  while (Date.now() < until) {
    const inbox = await (await fetch(mail + "/api/v1/messages?limit=50")).json() as {
      messages?: Array<{ ID?: string; To?: Array<{ Address?: string }> }>;
    };
    const message = inbox.messages?.find((m) => m.To?.some((to) => to.Address?.toLowerCase() === email));
    if (message?.ID) {
      const detail = await (await fetch(mail + "/api/v1/message/" + message.ID)).json() as { Text?: string; HTML?: string };
      const code = (detail.Text ?? detail.HTML ?? "").match(/\b\d{6}\b/)?.[0];
      if (code) return code;
    }
    await delay(250);
  }
  throw new Error("Timed out waiting for sign-in code");
}

async function signIn(email: string, name: string): Promise<string> {
  const send = await fetch(api + "/api/auth/email-otp/send-verification-otp", {
    method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:8081" },
    body: JSON.stringify({ email, type: "sign-in" }),
  });
  assert.equal(send.ok, true, "OTP should be sent");
  const response = await fetch(api + "/api/auth/sign-in/email-otp", {
    method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:8081" },
    body: JSON.stringify({ email, otp: await otp(email), name }),
  });
  assert.equal(response.ok, true, "OTP should create and sign in the resident");
  const cookie = (response.headers.getSetCookie?.() ?? []).map((v) => v.split(";")[0]).join("; ");
  assert.ok(cookie, "sign in should issue a session cookie");
  return cookie;
}

async function call(cookie: string, path: string, method = "GET", body?: unknown) {
  const response = await fetch(api + path, {
    method,
    headers: { cookie, origin: "http://localhost:8081", ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const raw = await response.text();
  let payload: any = {};
  try { payload = raw ? JSON.parse(raw) : {}; } catch {}
  return { response, payload };
}

test("six resident signup through a confirmed, private follow-up", { timeout: 240_000 }, async () => {
  let otherTenantCookie: string | undefined;
  const areaId = randomUUID();
  const buildingId = randomUUID();
  const venueId = randomUUID();
  const inviteCode = "ACCEPTANCE-" + buildingId.replaceAll("-", "").slice(0, 16);
  const inviteHash = createHash("sha256").update(inviteCode.toUpperCase()).digest("hex");
  const boundary = { type: "Polygon", coordinates: [[[-74,40.70],[-73.95,40.70],[-73.95,40.74],[-74,40.74],[-74,40.70]]] };
  try {
    await waitFor(mail + "/api/v1/messages?limit=1");
    if (accountsFile) {
      const prior = await readFile(accountsFile, "utf8").then(JSON.parse).catch((error) => {
        if (error.code === "ENOENT") return null;
        throw error;
      });
      if (prior) {
        const healthy = await db.query(
          "select count(*)::int as count from event_invites i join events e on e.id=i.event_id join users u on i.user_id=u.id where e.id=$1 and e.building_id=$2 and e.status='published' and e.starts_at>now()+interval '48 hours' and ((u.email=$3 and i.status='accepted') or (u.email=$4 and i.status='pending' and i.expires_at>now()))",
          [prior.eventId, prior.buildingId, prior.confirmed, prior.invited],
        );
        if (healthy.rows[0]?.count === 2) return;
        await db.query(
          "delete from pilot_areas p using buildings b where p.id=b.pilot_area_id and p.nta_code like 'TST%' and p.name='Acceptance Area' and b.id=$1",
          [prior.buildingId],
        );
      }
    }
    for (const role of ["borough_api","borough_auth","borough_worker","borough_agent"]) {
      await db.query("alter role " + role + " with login password '" + role + "'");
    }
    await db.query("grant connect on database borough_buddy to borough_api, borough_auth, borough_worker, borough_agent");
    await db.query("grant create on database borough_buddy to borough_worker");
    const workerConnect = await db.query("select has_database_privilege('borough_worker', current_database(), 'connect') as allowed");
    assert.equal(workerConnect.rows[0]?.allowed, true, "worker role must connect to the acceptance database");
    await db.query("insert into pilot_areas(id,nta_code,name,boundary_geojson) values($1,$2,'Acceptance Area',$3::jsonb)", [areaId,"TST"+buildingId.slice(0,8),JSON.stringify(boundary)]);
    await db.query("insert into buildings(id,pilot_area_id,name,timezone,latitude,longitude) values($1,$2,'Acceptance Building','America/New_York',40.72,-73.98)", [buildingId,areaId]);
    await db.query("insert into building_settings(building_id,agent_enabled,min_group_size,max_group_size) values($1,true,4,6)", [buildingId]);
    await db.query("insert into invite_codes(id,building_id,code_hash,max_uses) values($1,$2,$3,9)", [randomUUID(),buildingId,inviteHash]);
    const hours = Object.fromEntries(["sunday","monday","tuesday","wednesday","thursday","friday","saturday"].map((d)=>[d,{open:"08:00",close:"22:00"}]));
    await db.query("insert into amenities(id,building_id,source,source_id,name,address,category,neighborhood,latitude,longitude,public_access,open_hours,capacity,cost_cents,accessibility,restrictions,verification_status,verified_by,verified_at,last_checked_at,expires_at) values($1,$2,'acceptance',$3,'Public Test Cafe','1 Test Street','coffee','Acceptance Area',40.7201,-73.9801,true,$4::jsonb,20,0,'{}','{}','verified','acceptance',now(),now(),now()+interval '30 days')", [venueId,buildingId,venueId,JSON.stringify(hours)]);
    apiProcess = spawn("pnpm", ["--filter","@boroughbuddy/api","start"], { cwd: root, env: runtime, stdio: ["ignore", "pipe", "pipe"], detached: true });
    apiProcess.stdout?.on("data", (chunk) => { apiOutput += String(chunk); });
    apiProcess.stderr?.on("data", (chunk) => { apiOutput += String(chunk); });
    try { await waitFor(api + "/health"); } catch { throw new Error("API failed to start: " + apiOutput); }

    const agent = new Pool({ connectionString: runtime.AGENT_DATABASE_URL });
    try {
      await assert.rejects(agent.query("select email from users limit 1"), { code: "42501" });
      await assert.rejects(agent.query("select comment from event_feedback limit 1"), { code: "42501" });
      await assert.rejects(agent.query("select * from amenities limit 1"), { code: "42501" });
      await assert.rejects(agent.query("select * from facilities limit 1"), { code: "42501" });
      await assert.rejects(agent.query("select public.publish_agent_event('{}'::jsonb)"), { code: "42501" });
      const unscoped = await agent.query("select public.get_agent_context($1) as context", [buildingId]);
      assert.equal(unscoped.rows[0]?.context, null);
    } finally {
      await agent.end();
    }

    const tag = randomUUID().slice(0,8);
    const residents: Array<{ cookie: string; id: string; email: string }> = [];
    for (let n=0; n<9; n+=1) {
      const email = "resident-"+n+"-"+tag+"@boroughbuddy.test";
      const cookie = await signIn(email,"Resident "+n);
      const join = await call(cookie,"/api/buildings/join","POST",{inviteCode});
      assert.equal(join.response.status,201,JSON.stringify(join.payload));
      const profile = {
        firstName:"Resident "+n, isAdult:true, interests:["coffee","walking"], accessibilityNeeds:[],
        socialStyle:"easygoing", availability:Array.from({length:7},(_,weekday)=>({weekday,startMinute:480,endMinute:1320})),
        maxGroupSize:6,maxWalkMinutes:30,optedInToPlanning:n<8,consentVersion:"acceptance-2026-12",
      };
      if (n === 0) {
        assert.equal((await call(cookie, "/api/buildings/"+buildingId+"/events")).response.status,403);
        assert.equal((await call(cookie, "/api/me/profile", "PUT", {...profile,isAdult:false})).response.status,400);
      }
      const saved = await call(cookie,"/api/me/profile","PUT",profile);
      assert.equal(saved.response.status,200,JSON.stringify(saved.payload)+"\n"+apiOutput);
      const me=await call(cookie,"/api/me");
      assert.equal(me.response.status,200);
      assert.equal(me.payload.data.resident.onboardingComplete,true);
      assert.equal(me.payload.data.resident.interests.length,2);
      residents.push({cookie,id:String(me.payload.data.resident.id),email});
    }

    if (!keepDemoEvent) {
      const otherBuilding = randomUUID();
      const otherCode = "OTHER-" + otherBuilding.replaceAll("-", "").slice(0,16);
      const otherHash = createHash("sha256").update(otherCode.toUpperCase()).digest("hex");
      await db.query(
        "insert into buildings(id,pilot_area_id,name,timezone,latitude,longitude) values($1,$2,'Other Acceptance Building','America/New_York',40.72,-73.98)",
        [otherBuilding,areaId],
      );
      await db.query(
        "insert into invite_codes(id,building_id,code_hash,max_uses) values($1,$2,$3,1)",
        [randomUUID(),otherBuilding,otherHash],
      );
      const members = await Promise.all(
        [0,1].map(n => signIn("other-"+n+"-"+tag+"@boroughbuddy.test", "Other Resident")),
      );
      const joined = await Promise.all(
        members.map(cookie => call(cookie,"/api/buildings/join","POST",{inviteCode:otherCode})),
      );
      assert.equal(joined.filter(item => item.response.status === 201).length,1);
      const other = members[joined.findIndex(item => item.response.status === 201)];
      assert.equal((await call(other,"/api/me/profile","PUT", {
        firstName:"Other",isAdult:true,interests:["coffee","walking"],accessibilityNeeds:[],
        socialStyle:"easygoing",availability:[{weekday:0,startMinute:480,endMinute:1320}],
        maxGroupSize:6,maxWalkMinutes:20,optedInToPlanning:false,consentVersion:"acceptance-2026-12",
      })).response.status,200);
      assert.equal((await call(other,"/api/buildings/"+buildingId+"/events")).response.status,404);
      assert.equal((await call(residents[0].cookie,"/api/buildings/"+otherBuilding+"/events")).response.status,404);
      const alreadyJoined = await call(residents[0].cookie,"/api/buildings/join","POST",{inviteCode:otherCode});
      assert.equal(alreadyJoined.payload.data.building.id,buildingId);
      // Save the other tenant's session for event-specific authorization checks.
      otherTenantCookie = other;
    }

    await db.query("insert into resident_blocks(building_id,blocker_user_id,blocked_user_id) values($1,$2,$3)",[buildingId,residents[0].id,residents[1].id]);
    process.env.GLOBAL_AGENT_ENABLED="true";
    process.env.DATABASE_URL=runtime.DATABASE_URL;
    process.env.WORKER_DATABASE_URL=runtime.WORKER_DATABASE_URL;
    process.env.AGENT_DATABASE_URL=runtime.AGENT_DATABASE_URL;
    const {startWorker}=await import("../../../apps/worker/src/server.js");
    worker=await startWorker();
    await worker.send("agent.plan",{});
    const eventId=await waitForPlannerEvent(buildingId);
    const { coordinateBuilding } = await import("../../../apps/worker/src/coordinator.js");
    assert.deepEqual(await Promise.all([coordinateBuilding(buildingId), coordinateBuilding(buildingId)]), [null,null]);
    const pending=await db.query("select event_id,user_id from event_invites where building_id=$1 and status='pending' order by created_at",[buildingId]);
    assert.ok(pending.rows.length>=5,"scheduled coordinator queue should create a compatible group");
    const invitees=new Set(pending.rows.filter((r)=>String(r.event_id)===eventId).map((r)=>String(r.user_id)));
    assert.equal(invitees.size,6,"all six opted-in eligible residents should be invited");
    assert.ok(!invitees.has(residents[8].id),"opted-out residents must not be grouped");
    assert.ok(!(invitees.has(residents[0].id)&&invitees.has(residents[1].id)),"blocked residents must not be grouped together");
    const invited=residents.filter((r)=>invitees.has(r.id));
    const inviteNotices=await call(invited[0].cookie,"/api/me/notifications");
    assert.ok(inviteNotices.payload.data.some((item:any)=>item.eventId===eventId&&item.type==="invitation"),"invitation should create an in-app update");
    const draft=await call(invited[0].cookie,"/api/events/"+eventId);
    assert.equal(draft.response.status,200);
    assert.equal(draft.payload.data.status,"draft");
    assert.equal(draft.payload.data.venue.address,"");
    assert.equal(draft.payload.data.venue.name,"Shared after confirmation");
    assert.equal((await call(residents[8].cookie,"/api/events/"+eventId)).response.status,404);

    assert.equal((await call(invited[4].cookie,"/api/events/"+eventId+"/invitation","POST",{response:"accepted"})).response.status,200);
    assert.equal((await call(invited[4].cookie,"/api/events/"+eventId+"/invitation/withdraw","POST",{})).response.status,200);
    assert.equal((await call(invited[5].cookie,"/api/events/"+eventId+"/invitation","POST",{response:"declined"})).response.status,200);
    const respond = (resident: (typeof invited)[number]) =>
      call(resident.cookie, "/api/events/"+eventId+"/invitation", "POST", {response:"accepted"});
    const firstAccepts = await Promise.all(invited.slice(0,3).map(respond));
    assert.ok(firstAccepts.every(item => item.response.status === 200));
    await db.query("update amenities set expires_at=now()-interval '1 second' where id=$1",[venueId]);
    assert.equal((await respond(invited[3])).response.status,409,"expired venues cannot be confirmed");
    await db.query("update amenities set expires_at=now()+interval '30 days' where id=$1",[venueId]);
    await db.query("update building_settings set agent_enabled=false where building_id=$1",[buildingId]);
    assert.equal((await respond(invited[3])).response.status,409,"paused buildings cannot confirm drafts");
    await db.query("update building_settings set agent_enabled=true where building_id=$1",[buildingId]);
    const lastAccepts = await Promise.all([respond(invited[3]),respond(invited[3])]);
    assert.equal(lastAccepts.filter(item => item.payload.data?.confirmed).length,1);
    const confirmed=await call(invited[0].cookie,"/api/events/"+eventId);
    assert.equal(confirmed.payload.data.status,"published","four acceptances should confirm the gathering");
    assert.equal(confirmed.payload.data.venue.address,"1 Test Street");
    if (otherTenantCookie) {
      const path = "/api/events/"+eventId;
      assert.equal((await call(otherTenantCookie,path)).response.status,404);
      assert.equal((await call(otherTenantCookie,path+"/rsvp","POST")).response.status,404);
      assert.equal((await call(otherTenantCookie,path+"/rsvp","DELETE")).response.status,404);
      assert.equal((await call(otherTenantCookie,path+"/messages")).response.status,404);
    }
    const confirmationNotices=await call(invited[0].cookie,"/api/me/notifications");
    assert.ok(confirmationNotices.payload.data.some((item:any)=>item.eventId===eventId&&item.type==="published"),"confirmation should create an in-app update");

    const message="Acceptance group message "+tag;
    assert.equal((await call(invited[0].cookie,"/api/events/"+eventId+"/messages","POST",{body:message})).response.status,201);
    const messageNotices=await call(invited[1].cookie,"/api/me/notifications");
    assert.ok(messageNotices.payload.data.some((item:any)=>item.eventId===eventId&&item.type==="message"),"group messages should create private in-app updates");
    assert.equal((await call(residents[8].cookie,"/api/events/"+eventId+"/messages")).response.status,404);
    assert.equal((await call(invited[0].cookie,"/api/events/"+eventId+"/participants/"+invited[1].id+"/block","POST",{})).response.status,201);
    const blockedView=await call(invited[1].cookie,"/api/events/"+eventId+"/messages");
    assert.ok(!JSON.stringify(blockedView.payload).includes(message),"blocked participants must not see messages hidden by a block");

    if (!keepDemoEvent) {
      // Exercise the general RSVP route on a published fixture without private invitations.
      const eventId = randomUUID();
      await db.query(
        "insert into events(id,building_id,source,title,description,category,rationale,expected_attendance,starts_at,ends_at,timezone,status,capacity,min_participants,amenity_id) values($1,$2,'acceptance','Waitlist fixture','Synthetic','test','Test capacity',4,now()+interval '6 days',now()+interval '6 days 1 hour','America/New_York','published',5,4,$3)",
        [eventId,buildingId,venueId],
      );
      await db.query(
        "insert into event_rsvps(id,building_id,event_id,user_id,status) select gen_random_uuid(),$1,$2,user_id,'going' from unnest($3::uuid[]) as resident(user_id)",
        [buildingId,eventId,invited.slice(0,4).map(person=>person.id)],
      );
      const people = [invited[4], invited[5], residents[8]];
      const reserve = (resident: (typeof residents)[number]) =>
        call(resident.cookie, "/api/events/"+eventId+"/rsvp", "POST");
      const race = await Promise.all(people.slice(0,2).map(reserve));
      assert.deepEqual(race.map(item => item.payload.data?.status).sort(), ["going","waitlisted"]);
      const firstQueued = people[race.findIndex(item => item.payload.data.status === "waitlisted")];
      assert.equal((await reserve(people[2])).payload.data.status,"waitlisted");
      assert.equal((await reserve(firstQueued)).payload.data.status,"waitlisted");
      const winner = people[race.findIndex(item => item.payload.data.status === "going")];
      const cancellations = await Promise.all([
        call(winner.cookie,"/api/events/"+eventId+"/rsvp","DELETE"),
        call(winner.cookie,"/api/events/"+eventId+"/rsvp","DELETE"),
      ]);
      assert.equal(cancellations.filter(item => item.payload.data?.waitlistPromoted).length,1);
      const notices = await call(firstQueued.cookie, "/api/me/notifications");
      assert.equal(notices.payload.data.filter((item:any)=>item.type==="waitlist"&&item.eventId===eventId).length,1);
      await db.query("delete from events where id=$1", [eventId]);
    }

    // Simulated clock: move only fixture time, then let the real worker complete the event.
    await db.query("update events set starts_at=now()-interval '2 hours',ends_at=now()-interval '1 hour',updated_at=now() where id=$1",[eventId]);
    const {runLifecycleJobs}=await import("../../../apps/worker/src/coordinator.js");
    await runLifecycleJobs();
    assert.equal((await db.query("select status from events where id=$1",[eventId])).rows[0].status,"completed");
    for(const resident of invited.slice(0,4)) {
      const feedback=await call(resident.cookie,"/api/events/"+eventId+"/feedback","POST",{attended:true,enjoyment:5,feltSafe:true,wouldMeetAgain:true,comment:"Private feedback "+tag});
      assert.equal(feedback.response.status,201);
    }
    const detail=await call(invited[0].cookie,"/api/events/"+eventId);
    assert.ok(!JSON.stringify(detail.payload).includes("Private feedback"));
    assert.equal(Number((await db.query("select count(*) from event_feedback where event_id=$1",[eventId])).rows[0].count),4);

    process.env.GLOBAL_AGENT_ENABLED="true";
    process.env.WORKER_DATABASE_URL=runtime.WORKER_DATABASE_URL;
    process.env.AGENT_DATABASE_URL=runtime.AGENT_DATABASE_URL;
    const repeatPlanAt=new Date(Date.now()+8*86_400_000);
    await worker.send("agent.plan",{asOf:repeatPlanAt.toISOString()});
    const followupId=await waitForPlannerEvent(buildingId,eventId);
    const followup=(await db.query("select follow_up_event_id,status from events where id=$1",[followupId])).rows[0];
    assert.equal(String(followup.follow_up_event_id),eventId);
    assert.equal(followup.status,"draft");
    const repeatInvites=await db.query("select status,user_id from event_invites where event_id=$1",[followupId]);
    assert.ok(repeatInvites.rows.length>=4);
    assert.ok(repeatInvites.rows.every((row)=>row.status==="pending"),"repeat proposals require fresh acceptance");
    const repeatResidents=residents.filter((resident)=>repeatInvites.rows.some((row)=>String(row.user_id)===resident.id));
    for(const resident of repeatResidents.slice(0,4)) {
      assert.equal((await call(resident.cookie,"/api/events/"+followupId+"/invitation","POST",{response:"accepted"})).response.status,200);
    }
    assert.equal((await call(repeatResidents[0].cookie,"/api/events/"+followupId)).payload.data.status,"published","follow-up invitations require fresh acceptance");
    assert.ok(!apiOutput.includes(residents[0].email));
    assert.ok(!apiOutput.includes("Private feedback " + tag));
    assert.ok(!apiOutput.includes("Acceptance group message " + tag));
    assert.ok(!apiOutput.includes(inviteCode));
    if (keepDemoEvent) {
      const confirmed = repeatResidents[0].email;
      console.info("Synthetic local demo account: " + confirmed);
      if (accountsFile) {
        const invited = repeatResidents[4]?.email;
        assert.ok(invited, "the demo needs a pending invite after quorum");
        const accounts = { buildingId, eventId: followupId, confirmed, invited };
        const temporary = accountsFile + ".tmp";
        await writeFile(temporary, JSON.stringify(accounts), {mode:0o600});
        await rename(temporary, accountsFile);
      }
    } else {
      await db.query("update events set starts_at=now()+interval '24 hours',ends_at=now()+interval '25 hours',updated_at=now() where id=$1",[followupId]);
      assert.equal((await call(repeatResidents[3].cookie,"/api/events/"+followupId+"/rsvp","DELETE")).response.status,200);
      await runLifecycleJobs();
      const cancelledRepeat=(await db.query("select status,cancellation_reason from events where id=$1",[followupId])).rows[0];
      assert.equal(cancelledRepeat.status,"cancelled","the lifecycle cancels an event below quorum within 48 hours");
      assert.equal(cancelledRepeat.cancellation_reason,"low_rsvp");
      const cancellationNotice=await call(repeatResidents[0].cookie,"/api/me/notifications");
      assert.ok(cancellationNotice.payload.data.some((item:any)=>item.eventId===followupId&&item.type==="cancellation"),"cancellation should notify the remaining attendees");

      const declinedDraft = randomUUID();
      await db.query(
        "insert into events(id,building_id,source,title,description,category,rationale,expected_attendance,starts_at,ends_at,timezone,status,capacity,min_participants,amenity_id) values($1,$2,'acceptance','Declined draft fixture','Synthetic','test','Test cutoff',4,now()+interval '24 hours',now()+interval '25 hours','America/New_York','draft',6,4,$3)",
        [declinedDraft, buildingId, venueId],
      );
      await db.query(
        "insert into event_invites(id,building_id,event_id,user_id,status,expires_at) values($1,$2,$3,$4,'declined',now()-interval '24 hours')",
        [randomUUID(), buildingId, declinedDraft, residents[8].id],
      );
      await runLifecycleJobs();
      const closed = await db.query("select status from events where id=$1", [declinedDraft]);
      assert.equal(closed.rows[0].status, "cancelled", "the cutoff also closes drafts with only declined invitations");
      const declinedNotices = await call(residents[8].cookie, "/api/me/notifications");
      assert.ok(!declinedNotices.payload.data.some((item:any)=>item.eventId===declinedDraft));

    }
  } finally {
    if (worker) await worker.stop({graceful:true,timeout:10_000});
    if (keepDemoEvent || process.env.NODE_ENV === "test") {
      await db.query("update building_settings set agent_enabled=false where building_id=$1", [buildingId]);
    }
    if (process.env.DATABASE_URL) {
      const {closePools}=await import("@boroughbuddy/db");
      await closePools();
    }
    if (apiProcess?.pid) {
      try { process.kill(-apiProcess.pid, "SIGTERM"); } catch { apiProcess.kill("SIGTERM"); }
      await Promise.race([new Promise<void>((resolve) => apiProcess?.once("close", () => resolve())), delay(5_000)]);
    }
    await db.end();
  }
});
