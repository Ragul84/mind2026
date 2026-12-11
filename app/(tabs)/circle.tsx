import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  RefreshControl,
  ScrollView,
  Share,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { FontAwesome5, Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { WebView } from "react-native-webview";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { showBrandAlert } from "@/components/ui/BrandAlert";
import { useAuthContext } from "@/components/AuthProvider";
import { supabase } from "@/utils/supabaseService";
import { RedisService } from "@/utils/redisService";
import {
  buildCircleQuizRedisKey,
  searchCircleQuizTopics,
  type CircleQuizTopicOption,
} from "@/utils/circleQuizTopics";
import { V2026 } from "@/theme/v2026-tokens";
import {
  CircleService,
  type CircleAssignment,
  type CircleLearnerSignal,
  type CircleMember,
  type CircleNotification,
  type CircleProgressLink,
  type CircleQuiz,
  type CircleType,
  type LearningCircle,
} from "@/utils/circleService";

// Same liquid-wave engine as the Home tab's Daily Dose card — two
// counter-flowing wave gradients (Teal -> Emerald -> Sky Cyan -> Indigo),
// animated on a canvas so the identity card reads as one consistent
// "MindGains signature" moment instead of a flat color fill.
const LIQUID_CANVAS_HTML = `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <style>
    * { margin:0; padding:0; box-sizing:border-box; }
    html, body { width:100%; height:100%; overflow:hidden; background:transparent; }
    canvas { display:block; width:100%; height:100%; filter: blur(10px) saturate(190%); opacity: 0.90; }
  </style>
</head>
<body>
  <canvas id="c"></canvas>
  <script>
    const canvas = document.getElementById('c');
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, t = 0;
    function resize() {
      w = canvas.width = window.innerWidth || 360;
      h = canvas.height = window.innerHeight || 92;
    }
    window.addEventListener('resize', resize);
    resize();
    function draw() {
      ctx.clearRect(0,0,w,h);
      t += 0.016;

      const g1 = ctx.createLinearGradient(0, 0, w, 0);
      g1.addColorStop(0, 'rgba(15, 118, 110, 0.88)');
      g1.addColorStop(0.35, 'rgba(123, 227, 176, 0.85)');
      g1.addColorStop(0.70, 'rgba(56, 189, 248, 0.80)');
      g1.addColorStop(1, 'rgba(99, 102, 241, 0.78)');

      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x <= w; x += 4) {
        const y = Math.sin(x * 0.008 + t) * 34 + Math.cos(x * 0.015 - t * 0.85) * 20 + h * 0.62;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = g1;
      ctx.fill();

      const g2 = ctx.createLinearGradient(w, 0, 0, 0);
      g2.addColorStop(0, 'rgba(99, 102, 241, 0.75)');
      g2.addColorStop(0.35, 'rgba(56, 189, 248, 0.78)');
      g2.addColorStop(0.70, 'rgba(123, 227, 176, 0.82)');
      g2.addColorStop(1, 'rgba(15, 118, 110, 0.85)');

      ctx.beginPath();
      ctx.moveTo(0, 0);
      for (let x = 0; x <= w; x += 4) {
        const y = Math.cos(x * 0.010 - t * 0.95) * 30 + Math.sin(x * 0.018 + t * 0.75) * 18 + h * 0.48;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, 0);
      ctx.closePath();
      ctx.fillStyle = g2;
      ctx.fill();

      requestAnimationFrame(draw);
    }
    draw();
  </script>
</body>
</html>`;

const labels: Record<string, string> = {
  class: "Teacher class",
  family: "Family",
  mentor: "Mentor",
  teacher: "Teacher",
  student: "Learner",
  parent: "Parent",
  mentor_role: "Mentor",
};
type Role = "student" | "parent" | "mentor";

// One consistent icon-per-type, one accent color for all of them — the old
// screen used a different saturated hue (pink/indigo/teal) per circle type,
// which DESIGN.md's "exactly one accent per screen" rule doesn't allow. The
// icon shape does the differentiating now, not color.
// Reproduced live 2026-09-03: a light TEAL-tinted fill behind every icon
// badge, pill, and the code-share card added up to a screen that read as
// "all blue" even though each individual tint was faint. Checked the app's
// real reference screen (streak.tsx): its icon badges are plain white/
// neutral, the accent lives only in the glyph or text color, never a
// background wash — however small. This is that same neutral wash, used
// for every badge/pill background; teal only touches icon glyphs and text.
const BADGE_TINT = 'rgba(15, 23, 42, 0.05)';
const TYPE_META: Record<CircleType, { icon: string; title: string; body: string }> = {
  family: { icon: "heart", title: "Connect a parent", body: "Share the progress that matters." },
  class: { icon: "school", title: "Create a teacher class", body: "Assignments and class learning signals." },
  mentor: { icon: "user-friends", title: "Invite a mentor", body: "A focused view for someone you trust." },
};
const TYPE_ORDER: CircleType[] = ["family", "class", "mentor"];

export default function CircleScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuthContext();
  const [circles, setCircles] = useState<LearningCircle[]>([]);
  const [circleId, setCircleId] = useState<string | null>(null);
  const current = useMemo(
    () => circles.find((c) => c.id === circleId) || circles[0] || null,
    [circles, circleId],
  );
  const [signals, setSignals] = useState<CircleLearnerSignal[]>([]);
  const [members, setMembers] = useState<CircleMember[]>([]);
  const [assignments, setAssignments] = useState<CircleAssignment[]>([]);
  const [updates, setUpdates] = useState<CircleNotification[]>([]);
  const [progressLinks, setProgressLinks] = useState<CircleProgressLink[]>([]);
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [quizzes, setQuizzes] = useState<CircleQuiz[]>([]);
  const [modal, setModal] = useState<
    "switcher" | "create" | "join" | "assignment" | "updates" | "manage" | "scheduleQuiz" | null
  >(null);
  const [saving, setSaving] = useState(false);
  const [type, setType] = useState<CircleType>("class");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [role, setRole] = useState<Role>("student");
  const [task, setTask] = useState("");
  const [topic, setTopic] = useState("");
  const [subject, setSubject] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueChoice, setDueChoice] = useState<"none" | "3d" | "7d" | "14d">("3d");
  const [manageName, setManageName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [requestingId, setRequestingId] = useState<string | null>(null);
  const [quizTitle, setQuizTitle] = useState("");
  const [quizSearch, setQuizSearch] = useState("");
  const [quizSuggestions, setQuizSuggestions] = useState<CircleQuizTopicOption[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<CircleQuizTopicOption | null>(null);
  const [quizQuestionCount, setQuizQuestionCount] = useState(10);
  const [quizStartChoice, setQuizStartChoice] = useState<"now" | "15m" | "30m" | "1h" | "tomorrow9">("15m");
  const [schedulingQuiz, setSchedulingQuiz] = useState(false);
  const alert = (title: string, e?: any) =>
    showBrandAlert({
      title,
      message: e?.message || "Please try again.",
      icon: "alert-circle-outline",
    });
  const load = useCallback(async () => {
    try {
      const mine = await CircleService.getMine();
      setCircles(mine);
      setCircleId((id) =>
        mine.some((c) => c.id === id) ? id : mine[0]?.id || null,
      );
    } catch (e) {
      alert("Circle unavailable", e);
    } finally {
      setBusy(false);
      setRefreshing(false);
    }
  }, []);
  const loadCurrent = useCallback(async () => {
    if (!current) return;
    try {
      const isViewer = current.my_role === "parent" || current.my_role === "mentor";
      const [s, m, a, links, qz] = await Promise.all([
        CircleService.dashboard(current.id),
        CircleService.members(current.id),
        CircleService.assignments(current.id),
        isViewer ? CircleService.myProgressLinks(current.id) : Promise.resolve([]),
        CircleService.quizzes(current.id),
      ]);
      setSignals(s);
      setMembers(m);
      setAssignments(a);
      setProgressLinks(links);
      setQuizzes(qz);
    } catch (e) {
      alert("Learning view unavailable", e);
    }
  }, [current]);
  const loadUpdates = useCallback(async () => {
    try {
      setUpdates(await CircleService.notifications());
    } catch {}
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void loadCurrent();
  }, [loadCurrent]);
  useEffect(() => {
    void loadUpdates();
  }, [loadUpdates]);
  // Realtime — a teacher/parent shouldn't have to reopen the tab to find out
  // an assignment was completed or a progress request was answered.
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  useEffect(() => {
    if (!user?.id) return;
    channelRef.current = supabase
      .channel("circle-notifications-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "learning_circle_notifications", filter: `user_id=eq.${user.id}` },
        () => { void loadUpdates(); },
      )
      .subscribe();
    return () => {
      if (channelRef.current) supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    };
  }, [user?.id, loadUpdates]);
  const openCreate = (nextType: CircleType) => {
    setType(nextType);
    setName(
      nextType === "class"
        ? "My study class"
        : nextType === "family"
          ? "My family Circle"
          : "My mentor Circle",
    );
    setModal("create");
  };
  const create = async () => {
    if (name.trim().length < 2) return alert("Name your Circle");
    setSaving(true);
    try {
      const c = await CircleService.create(name.trim(), type);
      await load();
      setCircleId(c.id);
      setModal(null);
    } catch (e) {
      alert("Could not create Circle", e);
    } finally {
      setSaving(false);
    }
  };
  const join = async () => {
    if (!/^MG[A-Z0-9]{8}$/.test(code.trim()))
      return alert("Check the Circle code", {
        message: "It looks like MG1234ABCD.",
      });
    setSaving(true);
    try {
      const c: any = await CircleService.join(code.trim(), role);
      await load();
      setCircleId(c.id);
      setModal(null);
    } catch (e) {
      alert("Could not join Circle", e);
    } finally {
      setSaving(false);
    }
  };
  const dueChoiceMs: Record<typeof dueChoice, number | null> = {
    none: null,
    "3d": 3 * 86400000,
    "7d": 7 * 86400000,
    "14d": 14 * 86400000,
  };
  const assign = async () => {
    if (!current || task.trim().length < 2)
      return alert("Add an assignment title");
    setSaving(true);
    try {
      // Route straight into a subject-filtered Quiz Hub when the teacher
      // named a subject, instead of always dropping the learner on the
      // generic hub and ignoring what they typed.
      const quizRoute = subject.trim()
        ? `/quiz-hub?subject=${encodeURIComponent(subject.trim())}`
        : "/quiz-hub";
      const dueMs = dueChoiceMs[dueChoice];
      await CircleService.createAssignment({
        circleId: current.id,
        title: task.trim(),
        topic: topic.trim(),
        subject: subject.trim(),
        instructions: instructions.trim(),
        quizRoute,
        dueAt: dueMs ? new Date(Date.now() + dueMs).toISOString() : null,
      });
      setModal(null);
      await loadCurrent();
    } catch (e) {
      alert("Could not share assignment", e);
    } finally {
      setSaving(false);
    }
  };
  const updateTask = async (a: CircleAssignment) => {
    try {
      const done = a.my_status === "started";
      await CircleService.updateAssignmentProgress(
        a.id,
        done ? "completed" : "started",
      );
      await loadCurrent();
      if (!done && a.quiz_route) router.push(a.quiz_route as any);
    } catch (e) {
      alert("Could not update assignment", e);
    }
  };
  const request = async (learnerId: string) => {
    if (!current) return;
    setRequestingId(learnerId);
    try {
      await CircleService.requestProgressLink(current.id, learnerId);
      setProgressLinks((all) => {
        const rest = all.filter((l) => l.learner_user_id !== learnerId);
        return [...rest, { learner_user_id: learnerId, status: "pending", requested_at: new Date().toISOString(), decided_at: null }];
      });
      showBrandAlert({
        title: "Request sent",
        message: "The learner controls whether to share their summary.",
        icon: "shield-checkmark-outline",
      });
    } catch (e) {
      alert("Could not send request", e);
    } finally {
      setRequestingId(null);
    }
  };
  const leaveCircle = () => {
    if (!current) return;
    const isOwner = current.is_owner;
    showBrandAlert({
      title: isOwner ? "Delete this Circle?" : "Leave this Circle?",
      message: isOwner
        ? "You created this Circle. Leaving deletes it for everyone — all members, assignments and history are removed permanently."
        : "You can rejoin later with the Circle code if you change your mind.",
      icon: "log-out-outline",
      buttons: [
        { text: "Cancel", style: "cancel" },
        {
          text: isOwner ? "Delete Circle" : "Leave Circle",
          style: "destructive",
          onPress: async () => {
            try {
              await CircleService.leave(current.id);
              setModal(null);
              await load();
            } catch (e) {
              alert("Could not leave Circle", e);
            }
          },
        },
      ],
    });
  };
  const renameCircle = async () => {
    if (!current || manageName.trim().length < 2) return alert("Name your Circle");
    setRenaming(true);
    try {
      await CircleService.rename(current.id, manageName.trim());
      await load();
    } catch (e) {
      alert("Could not rename Circle", e);
    } finally {
      setRenaming(false);
    }
  };
  const rotateCode = () => {
    if (!current) return;
    showBrandAlert({
      title: "Reset the Circle code?",
      message: "The old code stops working immediately. Anyone who hasn't joined yet will need the new one.",
      icon: "refresh-outline",
      buttons: [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset code",
          onPress: async () => {
            setRotating(true);
            try {
              await CircleService.rotateCode(current.id);
              await load();
            } catch (e) {
              alert("Could not reset the code", e);
            } finally {
              setRotating(false);
            }
          },
        },
      ],
    });
  };
  const quizStartsAt = (choice: typeof quizStartChoice): string => {
    const now = Date.now();
    if (choice === "now") return new Date(now + 30000).toISOString();
    if (choice === "15m") return new Date(now + 15 * 60000).toISOString();
    if (choice === "30m") return new Date(now + 30 * 60000).toISOString();
    if (choice === "1h") return new Date(now + 60 * 60000).toISOString();
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.toISOString();
  };
  const onQuizSearchChange = (v: string) => {
    setQuizSearch(v);
    setSelectedTopic(null);
    setQuizSuggestions(searchCircleQuizTopics(v));
  };
  const pickQuizTopic = (opt: CircleQuizTopicOption) => {
    setSelectedTopic(opt);
    setQuizSearch(opt.label);
    setQuizSuggestions([]);
    if (!quizTitle.trim()) setQuizTitle(`${opt.topic.name} Quiz`);
  };
  const scheduleQuiz = async () => {
    if (!current || !selectedTopic) return alert("Pick a topic from the suggestions");
    if (quizTitle.trim().length < 2) return alert("Name this quiz");
    setSchedulingQuiz(true);
    try {
      const key = buildCircleQuizRedisKey(selectedTopic);
      const pulled = await RedisService.getQuestions(key, quizQuestionCount);
      if (!pulled.length) {
        return alert("No questions available for this topic yet", { message: "Try a different topic — this one's pool is still empty." });
      }
      await CircleService.createQuiz({
        circleId: current.id,
        title: quizTitle.trim(),
        topicLabel: selectedTopic.label,
        questions: pulled,
        questionCount: pulled.length,
        startsAt: quizStartsAt(quizStartChoice),
      });
      setModal(null);
      await loadCurrent();
    } catch (e) {
      alert("Could not schedule the quiz", e);
    } finally {
      setSchedulingQuiz(false);
    }
  };
  const removeMember = (m: CircleMember) => {
    if (!current) return;
    showBrandAlert({
      title: `Remove ${m.full_name}?`,
      message: "They lose access to this Circle immediately and can rejoin only with the Circle code.",
      icon: "person-remove-outline",
      buttons: [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            setRemovingId(m.user_id);
            try {
              await CircleService.removeMember(current.id, m.user_id);
              await Promise.all([load(), loadCurrent()]);
            } catch (e) {
              alert("Could not remove member", e);
            } finally {
              setRemovingId(null);
            }
          },
        },
      ],
    });
  };
  const openUpdate = (n: CircleNotification) => {
    const link =
      typeof n.payload?.link_id === "string" ? n.payload.link_id : null;
    const read = () => {
      void CircleService.markNotificationRead(n.id);
      setUpdates((all) =>
        all.map((x) =>
          x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x,
        ),
      );
    };
    if (n.kind === "progress_link_requested" && link)
      showBrandAlert({
        title: "Share your progress?",
        message:
          "Only high-level study signals are shared. Chats, answers and notes remain private.",
        icon: "shield-checkmark-outline",
        buttons: [
          { text: "Not now", style: "cancel", onPress: read },
          {
            text: "Approve",
            onPress: async () => {
              try {
                await CircleService.respondToProgressLink(link, true);
                read();
                await loadCurrent();
              } catch (e) {
                alert("Could not save choice", e);
              }
            },
          },
        ],
      });
    else read();
  };
  const teacher = current?.my_role === "teacher";
  const learner = current?.my_role === "student";
  const students = signals.filter((s) => s.role === "student");
  // Learners with revisions due surface first — the whole point of the
  // teacher view is spotting who needs attention, not reading an
  // alphabetical/insertion-order list top to bottom.
  const sortedStudents = useMemo(
    () => [...students].sort((a, b) => Number(b.due_revision_count || 0) - Number(a.due_revision_count || 0)),
    [students],
  );
  const me = signals[0];
  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <StatusBar barStyle="dark-content" backgroundColor={V2026.colors.background} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => (router.canGoBack() ? router.back() : router.replace('/home' as any))} accessibilityLabel="Back" style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', marginRight: 10 }}>
          <Ionicons name="chevron-back" size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>MINDGAINS CIRCLE</Text>
          <Text style={styles.title}>Together, you go further</Text>
        </View>
        <TouchableOpacity
          style={styles.notification}
          onPress={() => {
            setModal("updates");
            void loadUpdates();
          }}
        >
          <Ionicons name="notifications-outline" size={21} color={V2026.colors.primaryDeep} />
          {updates.some((n) => !n.read_at) && <View style={styles.dot} />}
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
              void loadCurrent();
            }}
            tintColor={V2026.colors.primaryDeep}
          />
        }
      >
        {busy ? (
          <View style={styles.loading}>
            <ActivityIndicator color={V2026.colors.primaryDeep} />
            <Text style={styles.muted}>Preparing your Circle…</Text>
          </View>
        ) : !current ? (
          <Welcome
            openCreate={openCreate}
            openJoin={() => {
              setCode("");
              setModal("join");
            }}
          />
        ) : (
          <>
            <View style={styles.idCard}>
              <View style={styles.idWaveWrap} pointerEvents="none">
                <WebView
                  source={{ html: LIQUID_CANVAS_HTML }}
                  scrollEnabled={false}
                  showsHorizontalScrollIndicator={false}
                  showsVerticalScrollIndicator={false}
                  style={{ width: '100%', height: 150, backgroundColor: 'transparent' }}
                  containerStyle={{ backgroundColor: 'transparent' }}
                  androidLayerType="hardware"
                />
                <LinearGradient
                  colors={['transparent', 'transparent', 'rgba(255,255,255,0.45)', '#FFFFFF']}
                  locations={[0, 0.55, 0.82, 1]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={StyleSheet.absoluteFillObject}
                />
              </View>
              <View style={styles.idTopRow} pointerEvents="none">
                <View style={styles.idKindPill}>
                  <View style={styles.idKindDot}>
                    <Ionicons
                      name={current.circle_type === 'class' ? 'school' : current.circle_type === 'family' ? 'heart' : 'people'}
                      size={12}
                      color="#FFFFFF"
                    />
                  </View>
                  <Text style={styles.idKindText} numberOfLines={1}>{labels[current.circle_type]?.toUpperCase()}</Text>
                </View>
                <View style={styles.idRolePill}>
                  <Text style={styles.idRoleText}>{labels[current.my_role] || current.my_role}</Text>
                </View>
              </View>

              <View style={styles.idBody}>
                <View style={styles.idTitleRow}>
                  <Text style={styles.idTitle} numberOfLines={1}>{current.name}</Text>
                  {circles.length > 1 && (
                    <View style={styles.circleCountPill}>
                      <Text style={styles.circleCountText}>{circles.length}</Text>
                    </View>
                  )}
                </View>

                <View style={styles.idFooter}>
                  <View>
                    <Text style={styles.codeMeta}>CIRCLE CODE</Text>
                    <Text style={styles.code}>{current.join_code}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.shareRaised}
                    onPress={() =>
                      void Share.share({
                        message: `Join my MindGains Circle "${current.name}" with code ${current.join_code}`,
                      })
                    }
                  >
                    <Ionicons name="share-social-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.shareTextWhite}>Share</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <View style={styles.actionPillRow}>
              <TouchableOpacity style={[styles.switchPill, { flex: 1 }]} onPress={() => setModal("switcher")}>
                <Ionicons name="swap-horizontal" size={15} color={V2026.colors.primaryDeep} />
                <Text style={styles.switchPillText}>Switch or add a circle</Text>
                <Ionicons name="chevron-forward" size={13} color={V2026.colors.primaryDeep} />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.managePill}
                onPress={() => {
                  setManageName(current.name);
                  setModal("manage");
                }}
              >
                <Ionicons name="settings-outline" size={16} color={V2026.colors.primaryDeep} />
              </TouchableOpacity>
            </View>
            <View style={styles.sectionHead}>
              <Text style={styles.kicker}>
                {teacher
                  ? "CLASS PULSE"
                  : learner
                    ? "YOUR LEARNING PULSE"
                    : "SHARED LEARNING"}
              </Text>
              <TouchableOpacity onPress={() => void loadCurrent()}>
                <Text style={styles.link}>Refresh</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.metrics}>
              {teacher ? (
                <>
                  <Metric value={students.length} label="learners" />
                  <MetricDivider />
                  <Metric
                    value={students.reduce(
                      (v, s) => v + Number(s.due_revision_count || 0),
                      0,
                    )}
                    label="revisions due"
                    warn={students.some((s) => Number(s.due_revision_count || 0) > 0)}
                  />
                  <MetricDivider />
                  <Metric
                    value={`${assignments.reduce((v, a) => v + Number(a.completed_count), 0)}/${assignments.reduce((v, a) => v + Number(a.assigned_count), 0)}`}
                    label="tasks done"
                  />
                </>
              ) : (
                <>
                  <Metric
                    value={me?.due_revision_count || 0}
                    label="revisions due"
                    warn={Number(me?.due_revision_count || 0) > 0}
                  />
                  <MetricDivider />
                  <Metric
                    value={me?.active_weak_topic_count || 0}
                    label="to strengthen"
                  />
                  <MetricDivider />
                  <Metric
                    value={`${assignments.filter((a) => a.my_status === "completed").length}/${assignments.length}`}
                    label="tasks done"
                  />
                </>
              )}
            </View>
            {teacher && (
              <TouchableOpacity
                style={styles.primaryCta}
                onPress={() => {
                  setTask("");
                  setTopic("");
                  setSubject("");
                  setInstructions("");
                  setDueChoice("3d");
                  setModal("assignment");
                }}
              >
                <Ionicons name="add-circle-outline" size={18} color={V2026.colors.surface} />
                <Text style={styles.primaryCtaText}>Create an assignment</Text>
              </TouchableOpacity>
            )}
            {teacher && (
              <TouchableOpacity
                style={styles.secondaryCta}
                onPress={() => {
                  setQuizTitle("");
                  setQuizSearch("");
                  setQuizSuggestions([]);
                  setSelectedTopic(null);
                  setQuizQuestionCount(10);
                  setQuizStartChoice("15m");
                  setModal("scheduleQuiz");
                }}
              >
                <Ionicons name="timer-outline" size={17} color={V2026.colors.primaryDeep} />
                <Text style={styles.secondaryCtaText}>Schedule a quiz</Text>
              </TouchableOpacity>
            )}
            {(teacher || quizzes.length > 0) && (
              <>
                <Text style={[styles.kicker, styles.sectionSpace]}>CLASS QUIZZES</Text>
                <View style={styles.card}>
                  {quizzes.length ? (
                    quizzes.map((q, i) => (
                      <QuizRow
                        key={q.id}
                        quiz={q}
                        isLast={i === quizzes.length - 1}
                        isTeacher={teacher}
                        onPress={() => {
                          const title = encodeURIComponent(q.title);
                          const topicLabel = encodeURIComponent(q.topic_label);
                          if (teacher) {
                            router.push(`/circle/quiz/${q.id}?mode=results&title=${title}&topicLabel=${topicLabel}` as any);
                          } else if (q.status === "live" && q.my_score == null) {
                            router.push(`/circle/quiz/${q.id}?mode=take&title=${title}&topicLabel=${topicLabel}&questionCount=${q.question_count}` as any);
                          }
                        }}
                      />
                    ))
                  ) : (
                    <EmptyText text="No quizzes scheduled yet." />
                  )}
                </View>
              </>
            )}
            <Text style={[styles.kicker, styles.sectionSpace]}>
              {teacher
                ? "LEARNER SIGNALS"
                : learner
                  ? "ASSIGNMENTS"
                  : "REQUEST PROGRESS ACCESS"}
            </Text>
            {teacher ? (
              <View style={styles.card}>
                {sortedStudents.length ? (
                  sortedStudents.map((s) => (
                    <SignalRow
                      key={s.learner_user_id}
                      name={s.full_name}
                      top={`${s.assignment_completed_count}/${s.assignment_total_count} tasks`}
                      bottom={
                        s.due_revision_count
                          ? `${s.due_revision_count} due`
                          : "On track"
                      }
                      warning={s.due_revision_count > 0}
                    />
                  ))
                ) : (
                  <EmptyText text="Students who join your class will appear here with high-level learning signals." />
                )}
              </View>
            ) : learner ? (
              <Assignments items={assignments} onPress={updateTask} />
            ) : (
              <View style={styles.card}>
                {members.filter((m) => m.role === "student").length ? (
                  members
                    .filter((m) => m.role === "student")
                    .map((m) => {
                      const link = progressLinks.find((l) => l.learner_user_id === m.user_id);
                      const status = link?.status;
                      return (
                        <TouchableOpacity
                          key={m.user_id}
                          style={styles.signal}
                          disabled={status === "pending" || status === "approved" || requestingId === m.user_id}
                          onPress={() => void request(m.user_id)}
                        >
                          <Avatar name={m.full_name} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.memberName}>{m.full_name}</Text>
                            <Text style={styles.muted}>
                              {status === "approved"
                                ? "You can see their learning summary."
                                : status === "pending"
                                  ? "Waiting for them to respond."
                                  : "They decide what gets shared."}
                            </Text>
                          </View>
                          {requestingId === m.user_id ? (
                            <ActivityIndicator size="small" color={V2026.colors.primaryDeep} />
                          ) : status === "approved" ? (
                            <View style={[styles.statusPill, { backgroundColor: 'rgba(0,212,199,0.14)' }]}>
                              <Ionicons name="checkmark" size={12} color={V2026.colors.primaryDeep} />
                            </View>
                          ) : status === "pending" ? (
                            <View style={styles.statusPill}>
                              <Text style={styles.status}>Requested</Text>
                            </View>
                          ) : (
                            <Text style={styles.link}>Request</Text>
                          )}
                        </TouchableOpacity>
                      );
                    })
                ) : (
                  <EmptyText text="A learner needs to join this Circle first." />
                )}
              </View>
            )}
          </>
        )}
      </ScrollView>
      <Modal visible={modal === "switcher"} transparent animationType="slide">
        <View style={styles.sheetShade}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Your circles</Text>
              <TouchableOpacity onPress={() => setModal(null)}>
                <Ionicons name="close" size={24} color={V2026.colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              {circles.length > 1 && (
                <>
                  <Text style={styles.sheetSectionLabel}>SWITCH TO</Text>
                  <View style={[styles.card, { marginBottom: 22 }]}>
                    {circles.map((c, i) => (
                      <TouchableOpacity
                        key={c.id}
                        style={[styles.circleRow, i === circles.length - 1 && styles.last]}
                        onPress={() => {
                          setCircleId(c.id);
                          setModal(null);
                        }}
                      >
                        <View style={styles.tabIcon}>
                          <Ionicons name={c.circle_type === 'class' ? 'school-outline' : c.circle_type === 'family' ? 'heart-outline' : 'people-outline'} size={16} color={V2026.colors.primaryDeep} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.memberName}>{c.name}</Text>
                          <Text style={styles.muted}>{labels[c.circle_type]} · {c.member_count} people</Text>
                        </View>
                        {c.id === current?.id && (
                          <Ionicons name="checkmark-circle" size={20} color={V2026.colors.primaryDeep} />
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </>
              )}
              <Text style={styles.sheetSectionLabel}>ADD A NEW CIRCLE</Text>
              <TypeChoices
                onPick={(t) => {
                  setModal(null);
                  openCreate(t);
                }}
              />
              <TouchableOpacity
                style={styles.outlineInModal}
                onPress={() => {
                  setModal(null);
                  setCode("");
                  setModal("join");
                }}
              >
                <Ionicons name="key-outline" size={17} color={V2026.colors.primaryDeep} />
                <Text style={styles.link}>Join with a Circle code instead</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={modal === "create"} transparent animationType="fade">
        <ModalCard
          title={`Create ${labels[type]}`}
          copy="You will receive a private Circle code to share with the right people."
        >
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={setName}
            placeholder="Circle name"
            placeholderTextColor={V2026.colors.textFaint}
          />
          <Buttons
            close={() => setModal(null)}
            action={create}
            saving={saving}
            label="Create Circle"
            backLabel="Back"
          />
        </ModalCard>
      </Modal>
      <Modal visible={modal === "join"} transparent animationType="fade">
        <ModalCard
          title="Join a Circle"
          copy="Use the private code shared by your teacher, parent or mentor."
        >
          <TextInput
            style={styles.input}
            value={code}
            onChangeText={(v) => setCode(v.toUpperCase())}
            placeholder="MG1234ABCD"
            placeholderTextColor={V2026.colors.textFaint}
            autoCapitalize="characters"
          />
          <View style={styles.roles}>
            {(["student", "parent", "mentor"] as Role[]).map((r) => (
              <TouchableOpacity
                key={r}
                style={[styles.role, role === r && styles.activeRole]}
                onPress={() => setRole(r)}
              >
                <Text
                  style={[styles.roleText, role === r && styles.activeRoleText]}
                >
                  {labels[r === "mentor" ? "mentor_role" : r]}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          <Buttons
            close={() => setModal(null)}
            action={join}
            saving={saving}
            label="Join Circle"
            backLabel="Back"
          />
        </ModalCard>
      </Modal>
      <Modal visible={modal === "assignment"} transparent animationType="fade">
        <ModalCard
          title="New class assignment"
          copy="Learners receive a focused task and can open Quiz Hub directly from it."
        >
          <TextInput
            style={styles.input}
            value={task}
            onChangeText={setTask}
            placeholder="Assignment title"
            placeholderTextColor={V2026.colors.textFaint}
          />
          <TextInput
            style={styles.input}
            value={topic}
            onChangeText={setTopic}
            placeholder="Topic (optional)"
            placeholderTextColor={V2026.colors.textFaint}
          />
          <TextInput
            style={styles.input}
            value={subject}
            onChangeText={setSubject}
            placeholder="Subject (opens Quiz Hub filtered to it)"
            placeholderTextColor={V2026.colors.textFaint}
          />
          <TextInput
            style={[styles.input, styles.multiline]}
            value={instructions}
            onChangeText={setInstructions}
            placeholder="Instructions (optional)"
            placeholderTextColor={V2026.colors.textFaint}
            multiline
          />
          <Text style={styles.dueLabel}>DUE</Text>
          <View style={styles.dueRow}>
            {(
              [
                { key: "3d", label: "3 days" },
                { key: "7d", label: "1 week" },
                { key: "14d", label: "2 weeks" },
                { key: "none", label: "No due date" },
              ] as const
            ).map((d) => (
              <TouchableOpacity
                key={d.key}
                style={[styles.dueChip, dueChoice === d.key && styles.activeRole]}
                onPress={() => setDueChoice(d.key)}
              >
                <Text style={[styles.roleText, dueChoice === d.key && styles.activeRoleText]}>{d.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Buttons
            close={() => setModal(null)}
            action={assign}
            saving={saving}
            label="Share task"
            backLabel="Back"
          />
        </ModalCard>
      </Modal>
      <Modal visible={modal === "scheduleQuiz"} transparent animationType="slide">
        <View style={styles.sheetShade}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Schedule a quiz</Text>
              <TouchableOpacity onPress={() => setModal(null)}>
                <Ionicons name="close" size={24} color={V2026.colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.sheetSectionLabel}>TOPIC</Text>
              <TextInput
                style={styles.input}
                value={quizSearch}
                onChangeText={onQuizSearchChange}
                placeholder="Type a topic — e.g. Fundamental Rights"
                placeholderTextColor={V2026.colors.textFaint}
              />
              {quizSuggestions.length > 0 && (
                <View style={[styles.card, { marginTop: 8 }]}>
                  {quizSuggestions.map((opt, i) => (
                    <TouchableOpacity
                      key={`${opt.exam.id}:${opt.subject.id}:${opt.topic.id}`}
                      style={[styles.suggestionRow, i === quizSuggestions.length - 1 && styles.last]}
                      onPress={() => pickQuizTopic(opt)}
                    >
                      <Text style={styles.memberName}>{opt.topic.name}</Text>
                      <Text style={styles.muted}>{opt.subject.name} · {opt.exam.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              {selectedTopic && (
                <View style={styles.selectedTopicPill}>
                  <Ionicons name="checkmark-circle" size={15} color={V2026.colors.primaryDeep} />
                  <Text style={styles.selectedTopicText} numberOfLines={1}>{selectedTopic.label}</Text>
                </View>
              )}

              <Text style={styles.dueLabel}>QUIZ TITLE</Text>
              <TextInput
                style={[styles.input, { marginTop: 0 }]}
                value={quizTitle}
                onChangeText={setQuizTitle}
                placeholder="Quiz title"
                placeholderTextColor={V2026.colors.textFaint}
              />

              <Text style={styles.dueLabel}>NUMBER OF QUESTIONS</Text>
              <View style={styles.dueRow}>
                {[10, 15, 25].map((n) => (
                  <TouchableOpacity
                    key={n}
                    style={[styles.dueChip, quizQuestionCount === n && styles.activeRole]}
                    onPress={() => setQuizQuestionCount(n)}
                  >
                    <Text style={[styles.roleText, quizQuestionCount === n && styles.activeRoleText]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.dueLabel}>STARTS</Text>
              <View style={styles.dueRow}>
                {(
                  [
                    { key: "now", label: "Right now" },
                    { key: "15m", label: "In 15 min" },
                    { key: "30m", label: "In 30 min" },
                    { key: "1h", label: "In 1 hour" },
                    { key: "tomorrow9", label: "Tomorrow 9 AM" },
                  ] as const
                ).map((s) => (
                  <TouchableOpacity
                    key={s.key}
                    style={[styles.dueChip, quizStartChoice === s.key && styles.activeRole]}
                    onPress={() => setQuizStartChoice(s.key)}
                  >
                    <Text style={[styles.roleText, quizStartChoice === s.key && styles.activeRoleText]}>{s.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.quizHint}>
                Every student gets notified now, again 5 minutes before it starts, and again the moment it goes live.
              </Text>

              <Buttons
                close={() => setModal(null)}
                action={scheduleQuiz}
                saving={schedulingQuiz}
                label="Schedule quiz"
                backLabel="Back"
              />
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={modal === "updates"} transparent animationType="slide">
        <View style={styles.sheetShade}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Circle updates</Text>
              <TouchableOpacity onPress={() => setModal(null)}>
                <Ionicons name="close" size={24} color={V2026.colors.textMuted} />
              </TouchableOpacity>
            </View>
            <ScrollView>
              {updates.length ? (
                updates.map((n) => (
                  <TouchableOpacity
                    key={n.id}
                    style={[styles.update, !n.read_at && styles.unread]}
                    onPress={() => openUpdate(n)}
                  >
                    <Text style={styles.memberName}>{n.title}</Text>
                    <Text style={styles.muted}>{n.body}</Text>
                  </TouchableOpacity>
                ))
              ) : (
                <EmptyText text="No Circle updates yet." />
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
      <Modal visible={modal === "manage"} transparent animationType="slide">
        <View style={styles.sheetShade}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Manage Circle</Text>
              <TouchableOpacity onPress={() => setModal(null)}>
                <Ionicons name="close" size={24} color={V2026.colors.textMuted} />
              </TouchableOpacity>
            </View>
            {current && (
              <ScrollView>
                {(current.is_owner || current.my_role === "teacher") ? (
                  <>
                    <Text style={styles.sheetSectionLabel}>CIRCLE NAME</Text>
                    <View style={{ flexDirection: "row", gap: 8, marginBottom: 22 }}>
                      <TextInput
                        style={[styles.input, { flex: 1, marginTop: 0 }]}
                        value={manageName}
                        onChangeText={setManageName}
                        placeholderTextColor={V2026.colors.textFaint}
                      />
                      <TouchableOpacity
                        style={styles.manageSaveBtn}
                        disabled={renaming || manageName.trim() === current.name}
                        onPress={renameCircle}
                      >
                        {renaming ? (
                          <ActivityIndicator size="small" color={V2026.colors.surface} />
                        ) : (
                          <Ionicons name="checkmark" size={18} color={V2026.colors.surface} />
                        )}
                      </TouchableOpacity>
                    </View>

                    <Text style={styles.sheetSectionLabel}>CIRCLE CODE</Text>
                    <TouchableOpacity style={[styles.outlineInModal, { marginTop: 0, marginBottom: 22 }]} onPress={rotateCode} disabled={rotating}>
                      {rotating ? (
                        <ActivityIndicator size="small" color={V2026.colors.primaryDeep} />
                      ) : (
                        <Ionicons name="refresh-outline" size={17} color={V2026.colors.primaryDeep} />
                      )}
                      <Text style={styles.link}>Reset the Circle code</Text>
                    </TouchableOpacity>

                    <Text style={styles.sheetSectionLabel}>MEMBERS</Text>
                    <View style={[styles.card, { marginBottom: 22 }]}>
                      {members.length ? (
                        members.map((m, i) => (
                          <View key={m.user_id} style={[styles.signal, i === members.length - 1 && styles.last]}>
                            <Avatar name={m.full_name} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.memberName}>{m.full_name}</Text>
                              <Text style={styles.muted}>{labels[m.role] || m.role}</Text>
                            </View>
                            {m.user_id !== user?.id && (
                              removingId === m.user_id ? (
                                <ActivityIndicator size="small" color={V2026.colors.textMuted} />
                              ) : (
                                <TouchableOpacity onPress={() => removeMember(m)}>
                                  <Ionicons name="person-remove-outline" size={19} color="#D97706" />
                                </TouchableOpacity>
                              )
                            )}
                          </View>
                        ))
                      ) : (
                        <EmptyText text="No members yet." />
                      )}
                    </View>
                  </>
                ) : (
                  <>
                    <Text style={styles.sheetSectionLabel}>MEMBERS</Text>
                    <View style={[styles.card, { marginBottom: 22 }]}>
                      {members.length ? (
                        members.map((m, i) => (
                          <View key={m.user_id} style={[styles.signal, i === members.length - 1 && styles.last]}>
                            <Avatar name={m.full_name} />
                            <View style={{ flex: 1 }}>
                              <Text style={styles.memberName}>{m.full_name}</Text>
                              <Text style={styles.muted}>{labels[m.role] || m.role}</Text>
                            </View>
                          </View>
                        ))
                      ) : (
                        <EmptyText text="No members yet." />
                      )}
                    </View>
                  </>
                )}
                <TouchableOpacity style={styles.dangerBtn} onPress={leaveCircle}>
                  <Ionicons name="log-out-outline" size={17} color="#DC2626" />
                  <Text style={styles.dangerBtnText}>
                    {current.is_owner ? "Delete this Circle" : "Leave this Circle"}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}
function TypeChoices({ onPick }: { onPick: (type: CircleType) => void }) {
  return (
    <View style={styles.card}>
      {TYPE_ORDER.map((t, i) => {
        const meta = TYPE_META[t];
        return (
          <TouchableOpacity
            key={t}
            style={[styles.choice, i === TYPE_ORDER.length - 1 && styles.last]}
            onPress={() => onPick(t)}
          >
            <View style={styles.choiceIcon}>
              <FontAwesome5 name={meta.icon as any} size={16} color={V2026.colors.primaryDeep} solid />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{meta.title}</Text>
              <Text style={styles.muted}>{meta.body}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={V2026.colors.textFaint} />
          </TouchableOpacity>
        );
      })}
    </View>
  );
}
function Welcome({
  openCreate,
  openJoin,
}: {
  openCreate: (type: CircleType) => void;
  openJoin: () => void;
}) {
  return (
    <>
      <LinearGradient
        colors={["#CCFBF1", "#EEF2FF", "#FDF4FF"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View style={styles.heroIcon}>
          <FontAwesome5
            name="hands-helping"
            size={20}
            color={V2026.colors.primaryDeep}
            solid
          />
        </View>
        <Text style={styles.heroKicker}>A PRIVATE LEARNING CIRCLE</Text>
        <Text style={styles.heroTitle}>Bring your people into the win.</Text>
        <Text style={styles.heroCopy}>
          Teachers see learning signals. Parents and mentors see a
          learner&apos;s summary only after that learner approves.
        </Text>
        <View style={styles.privacyPill}>
          <Ionicons
            name="shield-checkmark-outline"
            size={14}
            color={V2026.colors.primaryDeep}
          />
          <Text style={styles.privacyPillText}>
            Private by design · learner controlled
          </Text>
        </View>
      </LinearGradient>
      <Text style={styles.kicker}>BUILD YOUR CIRCLE</Text>
      <TypeChoices onPick={openCreate} />
      <TouchableOpacity style={styles.outline} onPress={openJoin}>
        <Ionicons name="key-outline" size={18} color={V2026.colors.primaryDeep} />
        <Text style={styles.link}>Join with a Circle code</Text>
      </TouchableOpacity>
    </>
  );
}
function Metric({ value, label, warn }: { value: string | number; label: string; warn?: boolean }) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, warn && styles.metricValueWarn]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}
function MetricDivider() {
  return <View style={styles.metricDivider} />;
}
function Avatar({ name }: { name: string }) {
  return (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}
function SignalRow({
  name,
  top,
  bottom,
  warning,
}: {
  name: string;
  top: string;
  bottom: string;
  warning: boolean;
}) {
  return (
    <View style={styles.signal}>
      {warning && <View style={styles.attentionDot} />}
      <Avatar name={name} />
      <View style={{ flex: 1 }}>
        <Text style={styles.memberName}>{name}</Text>
        <Text style={styles.muted}>{top}</Text>
      </View>
      <View style={[styles.statusPill, warning && styles.statusPillWarn]}>
        <Text style={[styles.status, warning && styles.warning]}>{bottom}</Text>
      </View>
    </View>
  );
}
function QuizRow({
  quiz,
  isLast,
  isTeacher,
  onPress,
}: {
  quiz: CircleQuiz;
  isLast: boolean;
  isTeacher: boolean;
  onPress: () => void;
}) {
  const when = new Date(quiz.starts_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const statusMeta =
    quiz.status === "live"
      ? { label: "Live now", color: "#0F766E", bg: "rgba(0,212,199,0.14)" }
      : quiz.status === "completed"
        ? { label: "Completed", color: "#475569", bg: "rgba(15,23,42,0.06)" }
        : { label: "Scheduled", color: "#B45309", bg: "#FEF3C7" };
  const attempted = quiz.my_score != null;
  const disabled = isTeacher ? false : quiz.status === "scheduled" || attempted;
  return (
    <TouchableOpacity style={[styles.signal, isLast && styles.last]} disabled={disabled} onPress={onPress}>
      <View style={styles.tabIcon}>
        <Ionicons name="timer-outline" size={16} color={V2026.colors.primaryDeep} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.memberName}>{quiz.title}</Text>
        <Text style={styles.muted}>
          {quiz.topic_label} · {quiz.question_count} Qs · {quiz.status === "scheduled" ? `Starts ${when}` : when}
          {isTeacher ? ` · ${quiz.attempt_count} attempted` : ""}
        </Text>
      </View>
      {!isTeacher && attempted ? (
        <View style={styles.statusPill}>
          <Text style={styles.status}>{Math.round(Number(quiz.my_score))}%</Text>
        </View>
      ) : (
        <View style={[styles.statusPill, { backgroundColor: statusMeta.bg }]}>
          <Text style={[styles.status, { color: statusMeta.color }]}>{statusMeta.label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}
function Assignments({
  items,
  onPress,
}: {
  items: CircleAssignment[];
  onPress: (item: CircleAssignment) => void;
}) {
  return (
    <View style={styles.card}>
      {items.length ? (
        items.map((a) => (
          <View key={a.id} style={styles.assignment}>
            <Text style={styles.memberName}>{a.title}</Text>
            {a.topic ? <Text style={styles.muted}>{a.topic}</Text> : null}
            {a.instructions ? (
              <Text style={styles.assignmentCopy}>{a.instructions}</Text>
            ) : null}
            <View style={styles.assignmentBottom}>
              <Text style={styles.muted}>
                {a.due_at
                  ? `Due ${new Date(a.due_at).toLocaleDateString()}`
                  : "No due date"}
              </Text>
              {a.my_status === "completed" ? (
                <Text style={styles.complete}>Completed</Text>
              ) : (
                <TouchableOpacity
                  style={styles.task}
                  onPress={() => onPress(a)}
                >
                  <Text style={styles.taskText}>
                    {a.my_status === "started" ? "Mark complete" : "Start"}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))
      ) : (
        <EmptyText text="No assignments yet. Keep moving with Quiz Hub or your revision queue." />
      )}
    </View>
  );
}
function EmptyText({ text }: { text: string }) {
  return <Text style={styles.empty}>{text}</Text>;
}
function ModalCard({
  title,
  copy,
  children,
}: {
  title: string;
  copy: string;
  children: React.ReactNode;
}) {
  const assignment = title.toLowerCase().includes("assignment");
  const joining = title.toLowerCase().includes("join");
  const adding = title.toLowerCase().includes("add");
  const icon = assignment
    ? "clipboard-check"
    : joining
      ? "key"
      : adding
        ? "user-plus"
        : title.toLowerCase().includes("class")
          ? "school"
          : "users";
  const eyebrow = assignment
    ? "FOCUSED STUDY TASK"
    : joining
      ? "PRIVATE INVITATION"
      : "MINDGAINS CIRCLE";
  return (
    <View style={styles.shade}>
      <View style={[styles.modalCard, { padding: 0, overflow: "hidden" }]}>
        <View style={styles.modalHeader}>
          <View style={styles.modalIcon}>
            <FontAwesome5 name={icon as any} size={18} color={V2026.colors.primaryDeep} solid />
          </View>
          <Text style={styles.modalEyebrow}>{eyebrow}</Text>
          <Text style={[styles.modalTitle, { marginTop: 4 }]}>{title}</Text>
          <Text style={styles.modalCopy}>{copy}</Text>
        </View>
        <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
          {children}
        </View>
      </View>
    </View>
  );
}
function Buttons({
  close,
  action,
  saving,
  label,
  backLabel = "Back",
}: {
  close: () => void;
  action: () => void;
  saving: boolean;
  label: string;
  backLabel?: string;
}) {
  return (
    <View style={styles.buttons}>
      <TouchableOpacity style={styles.cancel} onPress={close}>
        <Text style={styles.cancelText}>{backLabel}</Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.submit}
        onPress={action}
        disabled={saving}
      >
        {saving ? (
          <ActivityIndicator color={V2026.colors.surface} />
        ) : (
          <Text style={styles.submitText}>{label}</Text>
        )}
      </TouchableOpacity>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: V2026.colors.background },
  header: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  // Reproduced live 2026-09-03: the title had no width limit, so at 24px
  // bold it ran straight under the fixed-size bell button and got visually
  // cut off ("Together, you go further" clipping mid-word). flex:1 forces
  // it to wrap onto a second line instead of overflowing past a sibling.
  headerText: { flex: 1, marginRight: 12 },
  eyebrow: {
    fontFamily: "Poppins-Bold",
    fontSize: 10,
    letterSpacing: 1.7,
    color: V2026.colors.primaryDeep,
  },
  title: {
    fontFamily: "Poppins-Bold",
    fontSize: 22,
    color: V2026.colors.text,
    letterSpacing: -0.6,
    marginTop: 3,
  },
  notification: {
    width: 46,
    height: 46,
    borderRadius: V2026.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: V2026.colors.surface,
    ...V2026.shadows.milky,
  },
  dot: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: V2026.colors.error,
    borderWidth: 1,
    borderColor: V2026.colors.surface,
  },
  scroll: { padding: 18, paddingTop: 7, paddingBottom: 120 },
  hero: {
    padding: 21,
    borderRadius: V2026.radius.lg,
    marginBottom: 27,
    ...V2026.shadows.milky,
  },
  heroIcon: {
    width: 43,
    height: 43,
    borderRadius: V2026.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: V2026.colors.surface,
    ...V2026.shadows.milky,
  },
  heroKicker: {
    fontFamily: "Poppins-Bold",
    fontSize: 10,
    letterSpacing: 1.4,
    color: V2026.colors.primaryDeep,
    marginTop: 16,
  },
  heroTitle: {
    fontFamily: "Poppins-Bold",
    fontSize: 20,
    color: V2026.colors.text,
    marginTop: 5,
    letterSpacing: -0.45,
  },
  heroCopy: {
    fontFamily: "Inter-Regular",
    fontSize: 12.5,
    lineHeight: 19,
    color: V2026.colors.textMuted,
    marginTop: 7,
  },
  privacyPill: {
    alignSelf: "flex-start",
    marginTop: 15,
    backgroundColor: V2026.colors.surface,
    borderRadius: V2026.radius.full,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    gap: 5,
    alignItems: "center",
  },
  privacyPillText: {
    fontFamily: "Inter-Medium",
    fontSize: 10.5,
    color: V2026.colors.primaryDeep,
  },
  kicker: {
    fontFamily: "Poppins-Bold",
    fontSize: 10.5,
    letterSpacing: 1.3,
    color: V2026.colors.textMuted,
    marginLeft: 4,
    marginBottom: 10,
  },
  tabIcon: { width: 30, height: 30, borderRadius: V2026.radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: BADGE_TINT, marginBottom: 9 },
  circleHero: {
    padding: 16,
    borderRadius: V2026.radius.lg,
    marginBottom: 15,
    backgroundColor: V2026.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(0, 212, 199, 0.12)',
    shadowColor: V2026.colors.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  circleHeroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  circleHeroIcon: {
    width: 38,
    height: 38,
    borderRadius: V2026.radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BADGE_TINT,
  },
  circleCountPill: {
    backgroundColor: BADGE_TINT,
    borderRadius: V2026.radius.full,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  circleCountText: { fontFamily: 'Poppins-SemiBold', fontSize: 10.5, color: V2026.colors.primaryDeep },
  circleHeroKicker: {
    fontFamily: "Poppins-Bold",
    fontSize: 9.5,
    letterSpacing: 1.2,
    color: V2026.colors.primaryDeep,
  },
  circleHeroTitle: {
    fontFamily: 'Poppins-Bold',
    fontSize: 16,
    color: V2026.colors.text,
    marginTop: 1,
    letterSpacing: -0.3,
  },
  switchPill: {
    alignSelf: 'flex-start',
    marginBottom: 16,
    backgroundColor: BADGE_TINT,
    borderRadius: V2026.radius.full,
    paddingHorizontal: 13,
    paddingVertical: 9,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
  },
  switchPillText: { fontFamily: 'Poppins-SemiBold', fontSize: 11.5, color: V2026.colors.primaryDeep },
  actionPillRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  managePill: {
    width: 40,
    height: 40,
    borderRadius: V2026.radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: BADGE_TINT,
  },
  dueLabel: {
    fontFamily: 'Poppins-Bold',
    fontSize: 10,
    letterSpacing: 1.2,
    color: V2026.colors.textMuted,
    marginTop: 16,
    marginBottom: 8,
    marginLeft: 2,
  },
  dueRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  dueChip: {
    minWidth: 76,
    height: 37,
    paddingHorizontal: 12,
    borderRadius: V2026.radius.sm,
    backgroundColor: V2026.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  manageSaveBtn: {
    width: 49,
    borderRadius: V2026.radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: V2026.colors.primary,
  },
  dangerBtn: {
    height: 49,
    marginTop: 4,
    marginBottom: 8,
    borderRadius: V2026.radius.full,
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  dangerBtnText: { fontFamily: 'Poppins-SemiBold', fontSize: 13, color: '#DC2626' },
  // ── Identity card: same liquid-wave-into-white-body technique as the
  // Home tab's Daily Dose card, instead of a flat color fill. ──────────────
  idCard: {
    borderRadius: V2026.radius.lg,
    overflow: 'hidden',
    backgroundColor: V2026.colors.surface,
    borderWidth: 1,
    borderColor: V2026.colors.border,
    marginBottom: 15,
    ...V2026.shadows.milky,
  },
  idWaveWrap: {
    height: 150,
    position: 'relative',
    overflow: 'hidden',
  },
  idTopRow: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  idKindPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderRadius: V2026.radius.full,
    paddingVertical: 5,
    paddingRight: 10,
    paddingLeft: 5,
    maxWidth: '62%',
  },
  idKindDot: {
    width: 22,
    height: 22,
    borderRadius: 7,
    backgroundColor: V2026.colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  idKindText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 9.5,
    letterSpacing: 1,
    color: '#334155',
  },
  idRolePill: {
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: V2026.radius.full,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  idRoleText: {
    fontFamily: 'Poppins-Bold',
    fontSize: 10,
    color: V2026.colors.primaryDeep,
  },
  idBody: {
    paddingHorizontal: 16,
    paddingBottom: 16,
    paddingTop: 4,
  },
  idTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  idTitle: {
    fontFamily: 'Poppins-Bold',
    fontSize: 18,
    color: V2026.colors.text,
    letterSpacing: -0.3,
    flex: 1,
    marginRight: 10,
  },
  idFooter: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  shareRaised: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: V2026.radius.sm,
    backgroundColor: V2026.colors.primaryDeep,
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(0,0,0,0.16)',
  },
  shareTextWhite: {
    fontFamily: 'Poppins-SemiBold',
    fontSize: 12,
    color: '#FFFFFF',
  },
  sheetSectionLabel: {
    fontFamily: 'Poppins-Bold',
    fontSize: 10.5,
    letterSpacing: 1.3,
    color: V2026.colors.textMuted,
    marginLeft: 4,
    marginBottom: 10,
  },
  circleRow: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: V2026.colors.border,
  },
  // Was a large filled teal/cyan gradient block — read as a wall of blue,
  // not an accent. Flat white/neutral now, same as every other card; teal
  // only touches the code digits themselves and the share icon/label, never
  // a background fill.
  codeCard: {
    marginTop: 15,
    padding: 18,
    borderRadius: V2026.radius.lg,
    backgroundColor: V2026.colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    ...V2026.shadows.milky,
  },
  codeMeta: { fontFamily: "Inter-Medium", fontSize: 11, color: V2026.colors.textMuted, letterSpacing: 1 },
  code: {
    fontFamily: "Poppins-Bold",
    fontSize: 22,
    letterSpacing: 1.8,
    color: V2026.colors.primaryDeep,
    marginTop: 2,
  },
  codeHint: {
    fontFamily: "Inter-Regular",
    fontSize: 10.5,
    color: V2026.colors.textMuted,
    marginTop: 1,
  },
  share: {
    width: 58,
    height: 54,
    borderRadius: V2026.radius.sm,
    backgroundColor: BADGE_TINT,
    alignItems: "center",
    justifyContent: "center",
  },
  shareText: {
    fontFamily: "Poppins-SemiBold",
    fontSize: 10.5,
    color: V2026.colors.primaryDeep,
  },
  sectionHead: {
    marginTop: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  link: { fontFamily: "Poppins-SemiBold", fontSize: 12, color: V2026.colors.primaryDeep },
  metrics: {
    backgroundColor: V2026.colors.surface,
    borderRadius: V2026.radius.lg,
    paddingVertical: 17,
    flexDirection: "row",
    ...V2026.shadows.milky,
  },
  metric: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  metricDivider: { width: 1, backgroundColor: V2026.colors.border, marginVertical: 2 },
  metricValue: { fontFamily: "Poppins-Bold", fontSize: 20, color: V2026.colors.text },
  metricValueWarn: { color: "#D97706" },
  metricLabel: {
    fontFamily: "Inter-Regular",
    fontSize: 9.5,
    color: V2026.colors.textMuted,
    textAlign: "center",
    marginTop: 2,
  },
  primaryCta: {
    height: 50,
    borderRadius: V2026.radius.full,
    marginTop: 13,
    backgroundColor: V2026.colors.primary,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    ...V2026.shadows.primary,
  },
  primaryCtaText: {
    fontFamily: "Poppins-SemiBold",
    fontSize: 13,
    color: V2026.colors.surface,
  },
  secondaryCta: {
    height: 48,
    borderRadius: V2026.radius.full,
    marginTop: 10,
    backgroundColor: V2026.colors.surface,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    ...V2026.shadows.milky,
  },
  secondaryCtaText: {
    fontFamily: "Poppins-SemiBold",
    fontSize: 13,
    color: V2026.colors.primaryDeep,
  },
  suggestionRow: {
    padding: 13,
    borderBottomWidth: 1,
    borderBottomColor: V2026.colors.border,
  },
  selectedTopicPill: {
    marginTop: 10,
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: "100%",
    backgroundColor: BADGE_TINT,
    borderRadius: V2026.radius.full,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  selectedTopicText: {
    fontFamily: "Poppins-SemiBold",
    fontSize: 11.5,
    color: V2026.colors.primaryDeep,
    flexShrink: 1,
  },
  quizHint: {
    fontFamily: "Inter-Regular",
    fontSize: 11,
    lineHeight: 16,
    color: V2026.colors.textMuted,
    marginTop: 14,
  },
  sectionSpace: { marginTop: 25 },
  card: {
    backgroundColor: V2026.colors.surface,
    borderRadius: V2026.radius.lg,
    overflow: "hidden",
    ...V2026.shadows.milky,
  },
  choice: {
    padding: 15,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: V2026.colors.border,
  },
  last: { borderBottomWidth: 0 },
  choiceIcon: {
    width: 42,
    height: 42,
    borderRadius: V2026.radius.sm,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BADGE_TINT,
  },
  signal: {
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderBottomWidth: 1,
    borderBottomColor: V2026.colors.border,
  },
  attentionDot: { position: 'absolute', left: 6, top: 22, width: 6, height: 6, borderRadius: 3, backgroundColor: '#D97706' },
  avatar: {
    width: 39,
    height: 39,
    borderRadius: V2026.radius.sm,
    backgroundColor: BADGE_TINT,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontFamily: "Poppins-Bold", fontSize: 14, color: V2026.colors.primaryDeep },
  memberName: {
    fontFamily: "Poppins-SemiBold",
    fontSize: 13,
    color: V2026.colors.text,
  },
  muted: {
    fontFamily: "Inter-Regular",
    fontSize: 10.5,
    lineHeight: 15,
    color: V2026.colors.textMuted,
    marginTop: 2,
  },
  statusPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: V2026.radius.full, backgroundColor: BADGE_TINT },
  statusPillWarn: { backgroundColor: '#FEF3C7' },
  status: {
    fontFamily: "Inter-Medium",
    fontSize: 10,
    color: V2026.colors.primaryDeep,
  },
  warning: { color: "#B45309" },
  assignment: {
    padding: 15,
    borderBottomWidth: 1,
    borderBottomColor: V2026.colors.border,
  },
  assignmentCopy: {
    fontFamily: "Inter-Regular",
    fontSize: 12,
    color: V2026.colors.textMuted,
    lineHeight: 17,
    marginTop: 7,
  },
  assignmentBottom: {
    marginTop: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  task: {
    height: 31,
    paddingHorizontal: 12,
    borderRadius: V2026.radius.sm,
    backgroundColor: BADGE_TINT,
    justifyContent: "center",
  },
  taskText: {
    fontFamily: "Poppins-SemiBold",
    fontSize: 10.5,
    color: V2026.colors.primaryDeep,
  },
  complete: { fontFamily: "Poppins-SemiBold", fontSize: 11, color: V2026.colors.primaryDeep },
  outline: {
    height: 51,
    marginTop: 16,
    borderRadius: V2026.radius.full,
    backgroundColor: V2026.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
    ...V2026.shadows.milky,
  },
  outlineInModal: {
    height: 47,
    marginTop: 14,
    borderRadius: V2026.radius.full,
    backgroundColor: V2026.colors.background,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
  },
  empty: {
    padding: 18,
    fontFamily: "Inter-Regular",
    fontSize: 12,
    color: V2026.colors.textMuted,
    lineHeight: 18,
    textAlign: "center",
  },
  loading: { alignItems: "center", paddingVertical: 45, gap: 10 },
  shade: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,.48)",
    justifyContent: "center",
    padding: 22,
  },
  modalCard: { borderRadius: V2026.radius.lg, padding: 22, backgroundColor: V2026.colors.surface },
  modalHeader: {
    padding: 20,
    backgroundColor: V2026.colors.background,
  },
  modalIcon: {
    width: 46,
    height: 46,
    borderRadius: V2026.radius.sm,
    backgroundColor: V2026.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    ...V2026.shadows.milky,
  },
  modalEyebrow: {
    marginTop: 15,
    fontFamily: "Poppins-Bold",
    fontSize: 10,
    letterSpacing: 1.45,
    color: V2026.colors.primaryDeep,
  },
  modalTitle: { fontFamily: "Poppins-Bold", fontSize: 19, color: V2026.colors.text },
  modalCopy: {
    fontFamily: "Inter-Regular",
    fontSize: 12.5,
    lineHeight: 18,
    color: V2026.colors.textMuted,
    marginTop: 4,
  },
  input: {
    marginTop: 14,
    minHeight: 49,
    borderRadius: V2026.radius.md,
    paddingHorizontal: 14,
    fontFamily: "Inter-Medium",
    fontSize: 14,
    color: V2026.colors.text,
    backgroundColor: V2026.colors.background,
    ...V2026.shadows.milky,
  },
  multiline: { height: 80, paddingTop: 12, textAlignVertical: "top" },
  roles: { flexDirection: "row", gap: 7, marginTop: 14 },
  role: {
    flex: 1,
    height: 37,
    borderRadius: V2026.radius.sm,
    backgroundColor: V2026.colors.background,
    justifyContent: "center",
    alignItems: "center",
  },
  activeRole: { backgroundColor: BADGE_TINT },
  roleText: { fontFamily: "Poppins-SemiBold", fontSize: 11, color: V2026.colors.textMuted },
  activeRoleText: { color: V2026.colors.primaryDeep },
  buttons: { flexDirection: "row", gap: 10, marginTop: 22 },
  cancel: {
    flex: 1,
    height: 47,
    borderRadius: V2026.radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: V2026.colors.background,
  },
  cancelText: {
    fontFamily: "Poppins-SemiBold",
    fontSize: 13,
    color: V2026.colors.textMuted,
  },
  submit: {
    flex: 1,
    height: 47,
    borderRadius: V2026.radius.full,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: V2026.colors.primary,
    ...V2026.shadows.primary,
  },
  submitText: { fontFamily: "Poppins-SemiBold", fontSize: 13, color: V2026.colors.surface },
  sheetShade: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(15,23,42,.48)",
  },
  sheet: {
    minHeight: 280,
    maxHeight: "72%",
    backgroundColor: V2026.colors.surface,
    borderTopLeftRadius: V2026.radius.xl,
    borderTopRightRadius: V2026.radius.xl,
    padding: 20,
  },
  handle: {
    width: 42,
    height: 5,
    borderRadius: 3,
    alignSelf: "center",
    backgroundColor: V2026.colors.border,
    marginBottom: 15,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  sheetTitle: { fontFamily: "Poppins-Bold", fontSize: 19, color: V2026.colors.text },
  update: {
    padding: 14,
    borderRadius: V2026.radius.md,
    backgroundColor: V2026.colors.background,
    marginBottom: 8,
  },
  unread: { backgroundColor: "#ECFDF5" },
});
