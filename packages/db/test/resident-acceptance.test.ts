import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";
import { Pool } from "pg";

const root = new URL("../../../", import.meta.url).pathname;
const keepDemoEvent = process.env.BOROUGH_DEMO_MODE === "true";
const connectionString = process.env.MIGRATIONS_DATABASE_URL;
if (keepDemoEvent) {
  const target = connectionString ? new URL(connectionString) : undefined;
  assert.ok(
    target &&
      ["postgres:", "postgresql:"].includes(target.protocol) &&
      ["localhost", "127.0.0.1"].includes(target.hostname) &&
      ["", "5432"].includes(target.port) &&
      target.pathname === "/borough_buddy" &&
      !target.search,
    "The demo requires a disposable local borough_buddy database on port 5432.",
  );
}
const db = new Pool({ connectionString });
const api = "http://127.0.0.1:4000";
const mail = "http://127.0.0.1:8025";
const runtime = {
  ...process.env,
  NODE_ENV: "test",
  GLOBAL_AGENT_ENABLED: "true",
  AUTH_SECRET: "borough-buddy-acceptance-secret-key-2026",
  AUTH_BASE_URL: api,
  CLIENT_ORIGIN: "http://localhost:8081",
  DATABASE_URL: "postgres://borough_api:borough_api@127.0.0.1:5432/borough_buddy",
  AUTH_DATABASE_URL: "postgres://borough_auth:borough_auth@127.0.0.1:5432/borough_buddy",
  WORKER_DATABASE_URL: "postgres://borough_worker:borough_worker@127.0.0.1:5432/borough_buddy",
  AGENT_DATABASE_URL: "postgres://borough_agent:borough_agent@127.0.0.1:5432/borough_buddy",
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: "1025",
  API_PORT: "4000",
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
  const areaId = randomUUID();
  const buildingId = randomUUID();
  const venueId = randomUUID();
  const inviteCode = "ACCEPTANCE-" + buildingId.replaceAll("-", "").slice(0, 16);
  const inviteHash = createHash("sha256").update(inviteCode.toUpperCase()).digest("hex");
  const boundary = { type: "Polygon", coordinates: [[[-74,40.70],[-73.95,40.70],[-73.95,40.74],[-74,40.74],[-74,40.70]]] };
  try {
    await waitFor(mail + "/api/v1/messages?limit=1");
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
      const saved = await call(cookie,"/api/me/profile","PUT",profile);
      assert.equal(saved.response.status,200,JSON.stringify(saved.payload)+"\n"+apiOutput);
      const me=await call(cookie,"/api/me");
      assert.equal(me.response.status,200);
      assert.equal(me.payload.data.resident.onboardingComplete,true);
      assert.equal(me.payload.data.resident.interests.length,2);
      residents.push({cookie,id:String(me.payload.data.resident.id),email});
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
    for (const resident of invited.slice(0,4)) {
      assert.equal((await call(resident.cookie,"/api/events/"+eventId+"/invitation","POST",{response:"accepted"})).response.status,200);
    }
    const confirmed=await call(invited[0].cookie,"/api/events/"+eventId);
    assert.equal(confirmed.payload.data.status,"published","four acceptances should confirm the gathering");
    assert.equal(confirmed.payload.data.venue.address,"1 Test Street");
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
    if (keepDemoEvent) {
      console.info("Synthetic local demo account: " + repeatResidents[0].email);
    } else {
      await db.query("update events set starts_at=now()+interval '24 hours',ends_at=now()+interval '25 hours',updated_at=now() where id=$1",[followupId]);
      assert.equal((await call(repeatResidents[3].cookie,"/api/events/"+followupId+"/rsvp","DELETE")).response.status,200);
      await runLifecycleJobs();
      const cancelledRepeat=(await db.query("select status,cancellation_reason from events where id=$1",[followupId])).rows[0];
      assert.equal(cancelledRepeat.status,"cancelled","the lifecycle cancels an event below quorum within 48 hours");
      assert.equal(cancelledRepeat.cancellation_reason,"low_rsvp");
      const cancellationNotice=await call(repeatResidents[0].cookie,"/api/me/notifications");
      assert.ok(cancellationNotice.payload.data.some((item:any)=>item.eventId===followupId&&item.type==="cancellation"),"cancellation should notify the remaining attendees");
    }
  } finally {
    if (worker) await worker.stop({graceful:true,timeout:10_000});
    if (keepDemoEvent) {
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
