import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Clock3,
  ExternalLink,
  MapPin,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { FeedbackInput } from "@boroughbuddy/shared";
import { ApiError, api } from "../../src/api";
import {
  Body,
  Button,
  Eyebrow,
  InlineNotice,
  Screen,
  Tag,
  Title,
} from "../../src/components";
import { colors } from "../../src/theme";

function dateParts(startsAt: string, endsAt: string, timezone: string) {
  const start = new Date(startsAt);
  const end = new Date(endsAt);
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: timezone,
  }).format(start);
  const startTime = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone,
  }).format(start);
  const endTime = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone,
  }).format(end);
  return { day, time: `${startTime} – ${endTime}` };
}

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const eventId = (Array.isArray(id) ? id[0] : id) ?? "";
  const router = useRouter();
  const queryClient = useQueryClient();
  const [enjoyment, setEnjoyment] = useState(5);
  const [feltSafe, setFeltSafe] = useState(true);
  const [wouldMeetAgain, setWouldMeetAgain] = useState(true);
  const [comment, setComment] = useState("");
  const [attended, setAttended] = useState(true);
  const [messageDraft, setMessageDraft] = useState("");
  const event = useQuery({
    queryKey: ["event", eventId],
    queryFn: () => api.getEvent(eventId),
    enabled: Boolean(eventId),
    refetchOnMount: "always",
    refetchInterval: 15_000,
  });
  const canUseChat =
    event.data?.myRsvp === "going" &&
    ["published", "completed"].includes(event.data.status);
  const messages = useQuery({
    queryKey: ["event-messages", eventId],
    queryFn: () => api.getEventMessages(eventId),
    enabled: canUseChat,
    refetchInterval: 6000,
  });
  const refreshEventLists = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["event", eventId] }),
      queryClient.invalidateQueries({ queryKey: ["events"] }),
    ]);
  };
  const rsvp = useMutation({
    mutationFn: () => api.rsvp(eventId),
    onSuccess: refreshEventLists,
  });
  const invitation = useMutation({
    mutationFn: (response: "accepted" | "declined") =>
      api.respondToInvitation(eventId, response),
    onSuccess: async (result) => {
      await refreshEventLists();
      if (result.status === "declined") router.replace("/(tabs)");
    },
  });
  const withdrawInvitation = useMutation({
    mutationFn: () => api.withdrawInvitation(eventId),
    onSuccess: async () => {
      await refreshEventLists();
      router.replace("/(tabs)");
    },
  });
  const cancel = useMutation({
    mutationFn: () => api.cancelRsvp(eventId),
    onSuccess: refreshEventLists,
  });
  const feedback = useMutation({
    mutationFn: (input: FeedbackInput) => api.submitFeedback(eventId, input),
    onSuccess: refreshEventLists,
  });
  const sendMessage = useMutation({
    mutationFn: (body: string) => api.sendEventMessage(eventId, body),
    onSuccess: async () => {
      setMessageDraft("");
      await queryClient.invalidateQueries({
        queryKey: ["event-messages", eventId],
      });
    },
  });
  const safetyAction = useMutation({
    mutationFn: async ({
      userId,
      action,
    }: {
      userId: string;
      action: "report" | "block";
    }) =>
      action === "report"
        ? api.reportParticipant(eventId, userId, "other")
        : api.blockParticipant(eventId, userId),
  });

  if (event.isPending)
    return (
      <Screen scroll={false}>
        <View style={styles.loading}>
          <ActivityIndicator color={colors.green} size="large" />
        </View>
      </Screen>
    );
  if (event.isError) {
    return (
      <Screen>
        <Pressable style={styles.back} onPress={() => router.back()}>
          <ArrowLeft color={colors.ink} size={20} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
        <Eyebrow>Gathering</Eyebrow>
        <Title>We couldn’t open this gathering.</Title>
        <Body>
          {event.error instanceof ApiError
            ? event.error.message
            : "Check your connection and try again."}
        </Body>
        <Button onPress={() => void event.refetch()}>Try again</Button>
      </Screen>
    );
  }

  const item = event.data;
  const { day, time } = dateParts(item.startsAt, item.endsAt, item.timezone);
  const isGoing = item.myRsvp === "going";
  const isWaitlisted = item.myRsvp === "waitlisted";
  const spots = Math.max(0, item.capacity - item.goingCount);
  const canFeedback = item.status === "completed" && isGoing;
  const canRespondToInvitation = item.myInvitation === "pending";
  const canRsvp =
    item.status === "published" &&
    !canRespondToInvitation &&
    !isGoing &&
    !isWaitlisted;
  const confirmCancel = () =>
    Alert.alert(
      "Leave this gathering?",
      "If you have a spot, the next neighbor on the waitlist may be invited.",
      [
        { text: "Keep my spot", style: "cancel" },
        {
          text: "Leave gathering",
          style: "destructive",
          onPress: () => cancel.mutate(),
        },
      ],
    );

  const sendFeedback = () =>
    feedback.mutate(
      attended
        ? {
            attended: true,
            enjoyment,
            feltSafe,
            wouldMeetAgain,
            ...(comment.trim() ? { comment: comment.trim() } : {}),
          }
        : { attended: false },
    );
  const openVenue = () => {
    const url =
      "https://www.google.com/maps/search/?api=1&query=" +
      encodeURIComponent(item.venue.address);
    void Linking.openURL(url).catch(() => undefined);
  };

  return (
    <Screen>
      <Pressable style={styles.back} onPress={() => router.back()}>
        <ArrowLeft color={colors.ink} size={20} />
        <Text style={styles.backText}>Gatherings</Text>
      </Pressable>
      <View style={styles.heroIcon}>
        <CalendarDays color={colors.green} size={25} />
      </View>
      <Eyebrow>
        {item.category.replaceAll("-", " ")} ·{" "}
        {canRespondToInvitation
          ? "Your invitation"
          : item.status === "draft"
            ? "Gathering proposal"
            : item.status === "completed"
              ? "Past gathering"
              : "Neighborhood gathering"}
      </Eyebrow>
      <Title>{item.title}</Title>
      <Body>{item.description}</Body>

      <View style={styles.detailsCard}>
        <View style={styles.detailRow}>
          <View style={styles.detailIcon}>
            <CalendarDays color={colors.green} size={17} />
          </View>
          <View style={styles.detailCopy}>
            <Text style={styles.detailTitle}>{day}</Text>
            <Text style={styles.detailSub}>{time} · local time</Text>
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.detailRow}>
          <View style={styles.detailIcon}>
            <MapPin color={colors.green} size={17} />
          </View>
          <View style={styles.detailCopy}>
            <Text style={styles.detailTitle}>{item.venue.name}</Text>
            <Text style={styles.detailSub}>
              {item.venue.neighborhood} ·{" "}
              {item.venue.kind === "facility"
                ? "Community space"
                : "Public place"}
            </Text>
            {item.venue.kind === "amenity" && (
              <>
                <Text style={styles.addressText}>{item.venue.address}</Text>
                <Pressable
                  accessibilityRole="link"
                  onPress={openVenue}
                  style={styles.mapLink}
                >
                  <ExternalLink color={colors.green} size={14} />
                  <Text style={styles.mapLinkText}>Open in Maps</Text>
                </Pressable>
              </>
            )}
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.detailRow}>
          <View style={styles.detailIcon}>
            <Users color={colors.green} size={17} />
          </View>
          <View style={styles.detailCopy}>
            <Text style={styles.detailTitle}>
              {item.goingCount} neighbor{item.goingCount === 1 ? "" : "s"} going
            </Text>
            <Text style={styles.detailSub}>
              {item.minParticipants} needed · up to {item.capacity} spots
            </Text>
          </View>
        </View>
      </View>

      {item.venue.accessibility.length > 0 && (
        <View style={styles.accessCard}>
          <Text style={styles.accessTitle}>Access details</Text>
          <Text style={styles.accessBody}>
            {item.venue.accessibility
              .map((value) => value.replaceAll("-", " "))
              .join(" · ")}
          </Text>
        </View>
      )}

      {item.status === "published" && isGoing && (
        <InlineNotice>
          You’re in! We’ll let you know if anything changes.
        </InlineNotice>
      )}
      {item.status === "published" && isWaitlisted && (
        <InlineNotice>
          You’re on the waitlist. We’ll notify you if a spot opens.
        </InlineNotice>
      )}
      {item.status === "draft" && item.myInvitation === "accepted" && (
        <InlineNotice>
          You’re in. The coordinator is waiting for enough neighbors to accept
          before confirming the meetup.
        </InlineNotice>
      )}
      {canRespondToInvitation && (
        <>
          <InlineNotice>
            {item.status === "draft"
              ? `This meetup will be confirmed when at least ${item.minParticipants} neighbors accept.`
              : "This gathering is confirmed. Accept to reserve your place."}
          </InlineNotice>
          <Button
            onPress={() => invitation.mutate("accepted")}
            loading={invitation.isPending}
          >
            Accept invitation
          </Button>
          <Button
            secondary
            onPress={() => invitation.mutate("declined")}
            loading={invitation.isPending}
          >
            Not this time
          </Button>
        </>
      )}
      {item.status === "draft" && item.myInvitation === "accepted" && (
        <Button
          secondary
          onPress={() => withdrawInvitation.mutate()}
          loading={withdrawInvitation.isPending}
        >
          Withdraw my acceptance
        </Button>
      )}
      {canRsvp && (
        <Button onPress={() => rsvp.mutate()} loading={rsvp.isPending}>
          {spots > 0 ? "Save me a spot" : "Join the waitlist"}
        </Button>
      )}
      {(isGoing || isWaitlisted) && item.status === "published" && (
        <Button secondary onPress={confirmCancel} loading={cancel.isPending}>
          Cancel my RSVP
        </Button>
      )}
      {(rsvp.isError || cancel.isError || invitation.isError) && (
        <InlineNotice error>
          {(rsvp.error ?? cancel.error ?? invitation.error) instanceof Error
            ? (rsvp.error ?? cancel.error ?? invitation.error)?.message
            : "We couldn’t update your RSVP. Try again."}
        </InlineNotice>
      )}

      {canUseChat && (
        <View style={styles.chatCard}>
          <Eyebrow>Confirmed group</Eyebrow>
          <Text style={styles.chatTitle}>Group messages</Text>
          {messages.isError && (
            <InlineNotice error>
              We couldn’t load group messages. Try again in a moment.
            </InlineNotice>
          )}
          {(messages.data ?? []).map((message) => (
            <View
              key={message.id}
              style={[styles.message, message.isMine && styles.myMessage]}
            >
              <Text style={styles.messageAuthor}>
                {message.isMine ? "You" : message.senderName}
              </Text>
              <Text style={styles.messageBody}>{message.body}</Text>
              {!message.isMine && (
                <View style={styles.safetyActions}>
                  <Pressable
                    onPress={() =>
                      Alert.alert(
                        "Report participant",
                        "Send a private report to the Borough Buddy team?",
                        [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Report",
                            style: "destructive",
                            onPress: () =>
                              safetyAction.mutate({
                                userId: message.senderId,
                                action: "report",
                              }),
                          },
                        ],
                      )
                    }
                  >
                    <Text style={styles.safetyLink}>Report</Text>
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      Alert.alert(
                        "Block participant",
                        "They won’t be included in future gatherings with you, and their messages will be hidden from you.",
                        [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Block",
                            style: "destructive",
                            onPress: () =>
                              safetyAction.mutate({
                                userId: message.senderId,
                                action: "block",
                              }),
                          },
                        ],
                      )
                    }
                  >
                    <Text style={styles.safetyLink}>Block</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ))}
          {messages.isSuccess && messages.data.length === 0 && (
            <Text style={styles.feedbackBody}>
              Start the conversation with your meetup group.
            </Text>
          )}
          <TextInput
            maxLength={500}
            onChangeText={setMessageDraft}
            placeholder="Write a message to your group"
            placeholderTextColor="#9AA7A1"
            style={styles.messageInput}
            value={messageDraft}
          />
          <Button
            onPress={() => sendMessage.mutate(messageDraft)}
            loading={sendMessage.isPending}
            disabled={!messageDraft.trim()}
          >
            Send message
          </Button>
          {(sendMessage.isError || safetyAction.isError) && (
            <InlineNotice error>
              That action couldn’t be completed. Try again.
            </InlineNotice>
          )}
          {safetyAction.isSuccess && (
            <Text style={styles.privateNote}>
              Your safety action was sent privately.
            </Text>
          )}
          <Pressable
            onPress={() =>
              Alert.alert(
                "Report this gathering",
                "Send a private safety report to the Borough Buddy team?",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Report gathering",
                    style: "destructive",
                    onPress: () =>
                      api
                        .reportEvent(eventId, "safety")
                        .catch(() =>
                          Alert.alert(
                            "Couldn’t send report",
                            "Try again later.",
                          ),
                        ),
                  },
                ],
              )
            }
          >
            <Text style={styles.safetyLink}>Report this gathering</Text>
          </Pressable>
        </View>
      )}

      {canFeedback && (
        <View style={styles.feedbackCard}>
          <Eyebrow>After the meetup</Eyebrow>
          <Text style={styles.feedbackTitle}>
            {item.feedbackSubmitted
              ? "Thanks for sharing."
              : "How did it feel?"}
          </Text>
          {item.feedbackSubmitted ? (
            <Text style={styles.feedbackBody}>
              Your private feedback helps improve future gatherings.
            </Text>
          ) : (
            <>
              <Text style={styles.question}>Did you attend?</Text>
              <View style={styles.toggleRow}>
                <Tag selected={attended} onPress={() => setAttended(true)}>
                  Yes, I attended
                </Tag>
                <Tag selected={!attended} onPress={() => setAttended(false)}>
                  No
                </Tag>
              </View>
              {attended && (
                <>
                  <Text style={styles.question}>
                    How much did you enjoy it?
                  </Text>
                  <View style={styles.ratingRow}>
                    {[1, 2, 3, 4, 5].map((value) => (
                      <Pressable
                        key={value}
                        accessibilityRole="button"
                        accessibilityLabel={`${value} out of 5`}
                        accessibilityState={{ selected: enjoyment === value }}
                        onPress={() => setEnjoyment(value)}
                        style={[
                          styles.rating,
                          enjoyment === value && styles.ratingSelected,
                        ]}
                      >
                        <Text
                          style={[
                            styles.ratingText,
                            enjoyment === value && styles.ratingTextSelected,
                          ]}
                        >
                          {value}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Text style={styles.question}>
                    Did you feel safe and welcome?
                  </Text>
                  <View style={styles.toggleRow}>
                    <Tag selected={feltSafe} onPress={() => setFeltSafe(true)}>
                      Yes
                    </Tag>
                    <Tag
                      selected={!feltSafe}
                      onPress={() => setFeltSafe(false)}
                    >
                      No
                    </Tag>
                  </View>
                  <Text style={styles.question}>
                    Would you meet this group again?
                  </Text>
                  <View style={styles.toggleRow}>
                    <Tag
                      selected={wouldMeetAgain}
                      onPress={() => setWouldMeetAgain(true)}
                    >
                      Yes
                    </Tag>
                    <Tag
                      selected={!wouldMeetAgain}
                      onPress={() => setWouldMeetAgain(false)}
                    >
                      Maybe not
                    </Tag>
                  </View>
                  <Text style={styles.question}>
                    Anything else?{" "}
                    <Text style={styles.optional}>(optional and private)</Text>
                  </Text>
                  <TextInput
                    multiline
                    maxLength={1000}
                    onChangeText={setComment}
                    placeholder="Share a note for the Borough Buddy team"
                    placeholderTextColor="#9AA7A1"
                    style={styles.comment}
                    textAlignVertical="top"
                    value={comment}
                  />
                  <Text style={styles.privateNote}>
                    Your comment is private and never shown to the event
                    planner.
                  </Text>
                </>
              )}
              {feedback.isError && (
                <InlineNotice error>
                  Couldn’t save your feedback. Please try again.
                </InlineNotice>
              )}
              <Button
                onPress={sendFeedback}
                loading={feedback.isPending}
                icon={<Check color={colors.white} size={17} />}
              >
                {attended ? "Send private feedback" : "Save attendance"}
              </Button>
            </>
          )}
        </View>
      )}
      {!canFeedback && item.status === "completed" && !isGoing && (
        <InlineNotice>
          Feedback is available to neighbors who attended.
        </InlineNotice>
      )}
      {item.status === "cancelled" && (
        <InlineNotice error>This gathering has been cancelled.</InlineNotice>
      )}
      {item.status === "published" && !isGoing && !isWaitlisted && (
        <View style={styles.freePill}>
          <Text style={styles.freeText}>FREE TO JOIN</Text>
        </View>
      )}
      <View style={styles.footerNote}>
        <Clock3 color={colors.muted} size={14} />
        <Text style={styles.footerText}>
          RSVPs close 48 hours before the gathering.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: { flex: 1, alignItems: "center", justifyContent: "center" },
  back: {
    alignSelf: "flex-start",
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    paddingVertical: 8,
  },
  backText: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  heroIcon: {
    width: 53,
    height: 53,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.mint,
  },
  detailsCard: {
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
  },
  detailRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 15,
  },
  detailIcon: {
    width: 37,
    height: 37,
    borderRadius: 13,
    backgroundColor: colors.mintSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  detailCopy: { flex: 1, gap: 4 },
  detailTitle: { color: colors.ink, fontSize: 13, fontWeight: "700" },
  detailSub: { color: colors.muted, fontSize: 11 },
  addressText: {
    color: colors.ink,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  mapLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingTop: 4,
    alignSelf: "flex-start",
  },
  mapLinkText: { color: colors.green, fontSize: 11, fontWeight: "700" },
  divider: { height: 1, backgroundColor: colors.line, marginLeft: 49 },
  accessCard: {
    borderRadius: 17,
    backgroundColor: "#F2F5EF",
    padding: 14,
    gap: 5,
  },
  accessTitle: { color: colors.ink, fontWeight: "700", fontSize: 12 },
  accessBody: { color: colors.muted, fontSize: 11 },
  chatCard: {
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 17,
    gap: 11,
  },
  chatTitle: { color: colors.ink, fontSize: 20, fontWeight: "800" },
  message: {
    alignSelf: "flex-start",
    maxWidth: "90%",
    backgroundColor: colors.paper,
    borderRadius: 15,
    padding: 12,
    gap: 4,
  },
  myMessage: { alignSelf: "flex-end", backgroundColor: colors.mintSoft },
  messageAuthor: { color: colors.greenDark, fontSize: 10, fontWeight: "800" },
  messageBody: { color: colors.ink, fontSize: 13, lineHeight: 19 },
  safetyActions: { flexDirection: "row", gap: 16, paddingTop: 4 },
  safetyLink: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    paddingVertical: 5,
  },
  messageInput: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: "#FBFCFA",
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.ink,
    fontSize: 13,
  },
  feedbackCard: {
    backgroundColor: colors.white,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 17,
    gap: 11,
  },
  feedbackTitle: { color: colors.ink, fontSize: 20, fontWeight: "800" },
  feedbackBody: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  question: {
    color: colors.ink,
    fontSize: 12,
    fontWeight: "700",
    marginTop: 3,
  },
  ratingRow: { flexDirection: "row", gap: 8 },
  rating: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: "center",
    justifyContent: "center",
  },
  ratingSelected: { backgroundColor: colors.green, borderColor: colors.green },
  ratingText: { color: colors.muted, fontWeight: "700" },
  ratingTextSelected: { color: colors.white },
  toggleRow: { flexDirection: "row", gap: 8 },
  comment: {
    minHeight: 92,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    backgroundColor: "#FBFCFA",
    padding: 12,
    color: colors.ink,
    fontSize: 13,
  },
  optional: { color: colors.muted, fontWeight: "400" },
  privateNote: { color: colors.muted, fontSize: 10, lineHeight: 15 },
  freePill: {
    alignSelf: "flex-start",
    backgroundColor: colors.mintSoft,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  freeText: {
    color: colors.green,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  footerNote: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 2,
  },
  footerText: { color: colors.muted, fontSize: 10 },
});
