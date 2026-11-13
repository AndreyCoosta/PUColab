"use client";

import { create } from "zustand";
import { createClient } from "@/lib/supabase/client";
import {
  DEFAULT_MAX_CREDITS,
  buildCurriculum,
  defaultPlan,
  samePlan,
  sanitizePlan,
  withExtras,
  type Curriculum,
  type GroupRow,
  type PlanState,
  type PrereqRow,
  type SubjectRow,
} from "@/lib/plan";

/** Quem está vendo o fluxograma (do perfil; tudo vazio para quem não entrou). */
export type PlanViewer = {
  userId: string | null;
  course: string | null;
  /** Período do aluno no perfil. */
  period: number | null;
  /** "Minhas disciplinas" do aluno. */
  enrolled: string[];
};

/** local: só neste navegador (sem conta). saving/saved/error: envio para a conta. */
export type SaveStatus = "local" | "saving" | "saved" | "error";

type PlanRow = { current_period: number; until_period: number; max_credits: number | null; done: unknown; pins: unknown; extras?: unknown };

type State = {
  status: "loading" | "ready" | "error";
  /** Cursos que já têm currículo. */
  courses: string[];
  /** Curso em exibição; null quando o curso do aluno ainda não tem currículo. */
  course: string | null;
  curriculum: Curriculum | null;
  plan: PlanState | null;
  /** Planos anteriores, do mais antigo ao mais recente, para desfazer. */
  history: PlanState[];
  save: SaveStatus;
  viewer: PlanViewer;
  /** Carrega o currículo e o plano; `course` troca o curso em exibição. */
  open: (viewer: PlanViewer, course?: string) => Promise<void>;
  /** Aplica uma mudança ao plano, guarda a versão anterior e salva. */
  change: (fn: (cur: Curriculum, plan: PlanState) => PlanState) => void;
  undo: () => void;
  /** Volta ao plano padrão do período atual (sem marcações nem escolhas). */
  reset: () => void;
  /** Tenta enviar de novo depois de um erro. */
  retry: () => void;
};

// ---------- Cópia no navegador ----------
// Sem conta, é onde o plano fica. Com conta, guarda o que ainda não chegou ao banco
// (synced: false) para não perder nada se a pessoa fechar a aba ou ficar sem conexão.
type Cached = { plan: unknown; synced: boolean };
const cacheKey = (userId: string | null, course: string) => `puccolab-plano:${userId ?? "visitante"}:${course}`;

function readCache(key: string): Cached | null {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    return raw && typeof raw === "object" && "plan" in raw ? { plan: raw.plan, synced: raw.synced === true } : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, value: Cached | null) {
  try {
    if (value) localStorage.setItem(key, JSON.stringify(value));
    else localStorage.removeItem(key);
  } catch {
    // armazenamento bloqueado: o plano vale só para esta visita (ou só na conta)
  }
}

const NOBODY: PlanViewer = { userId: null, course: null, period: null, enrolled: [] };
const SAVE_DELAY = 700;
let openCount = 0;
let saveTimer: ReturnType<typeof setTimeout> | undefined;
/** O banco já tem a coluna course_plans.extras (o plano lido veio com ela, ou um envio com ela deu certo). */
let extrasKnown = false;

/**
 * Fluxograma: o currículo do curso (tabelas course_*, 0018) e o plano de quem está vendo.
 * O plano de quem tem conta fica em course_plans; o de visitante, só no navegador.
 */
export const usePlan = create<State>()((set, get) => {
  /** Envia o plano atual para a conta (logo depois da última mudança). */
  async function push() {
    const { plan, course, viewer } = get();
    if (!plan || !course || !viewer.userId) return;
    // A coluna extras veio na 0019. Enquanto o plano não tem disciplina de fora, ela não é
    // enviada: assim o resto continua salvando num banco que ainda não rodou a migração.
    const sendExtras = extrasKnown || Object.keys(plan.extras).length > 0;
    const { error } = await createClient()
      .from("course_plans")
      .upsert(
        {
          course,
          current_period: plan.current,
          until_period: plan.until,
          max_credits: plan.maxCredits,
          done: plan.done,
          pins: plan.pins,
          ...(sendExtras ? { extras: plan.extras } : {}),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,course" },
      );
    // Mudou de novo (ou de conta) enquanto enviava: o envio seguinte cuida disso.
    const now = get();
    if (now.plan !== plan || now.course !== course || now.viewer.userId !== viewer.userId) return;
    if (error) return set({ save: "error" });
    if (sendExtras) extrasKnown = true;
    writeCache(cacheKey(viewer.userId, course), { plan, synced: true });
    set({ save: "saved" });
  }

  function schedulePush() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(push, SAVE_DELAY);
  }

  /** Guarda o plano novo no navegador e, com conta, agenda o envio. */
  function store(plan: PlanState, history: PlanState[]) {
    const { course, viewer } = get();
    if (!course) return;
    writeCache(cacheKey(viewer.userId, course), { plan, synced: !viewer.userId });
    set({ plan, history, save: viewer.userId ? "saving" : "local" });
    if (viewer.userId) schedulePush();
  }

  return {
    status: "loading",
    courses: [],
    course: null,
    curriculum: null,
    plan: null,
    history: [],
    save: "local",
    viewer: NOBODY,

    open: async (viewer, course) => {
      const ticket = ++openCount;
      clearTimeout(saveTimer);
      set({ status: "loading", viewer });
      const supabase = createClient();

      const list = await supabase.from("course_curricula").select("course").order("course");
      if (ticket !== openCount) return;
      if (list.error) return set({ status: "error" });
      const courses = (list.data as { course: string }[]).map((r) => r.course);

      // O curso pedido; senão o do perfil. Quem não tem curso (visitante, professor) vê o primeiro da lista.
      const wanted = course ?? viewer.course;
      // Curso sem currículo cadastrado também abre: a grade vem vazia e o aluno põe as disciplinas dele.
      const chosen = wanted ?? courses[0] ?? null;
      if (!chosen) return set({ status: "ready", courses, course: null, curriculum: null, plan: null, history: [], save: "local" });

      const [subjects, groups, prereqs, saved] = await Promise.all([
        supabase.from("course_subjects").select("subject_code, period, credits, min_credits, subjects(name)").eq("course", chosen),
        supabase.from("course_groups").select("code, name, period, credits").eq("course", chosen),
        supabase.from("course_prerequisites").select("subject_code, requires_code, kind").eq("course", chosen),
        viewer.userId
          ? supabase.from("course_plans").select("*").eq("user_id", viewer.userId).eq("course", chosen).maybeSingle()
          : null,
      ]);
      if (ticket !== openCount) return;
      // Sem conseguir ler o plano da conta, não segue com um plano em branco: a próxima mudança
      // salvaria por cima do que a pessoa já tinha.
      if (subjects.error || groups.error || prereqs.error || saved?.error) return set({ status: "error" });

      const curriculum = buildCurriculum(chosen, subjects.data as unknown as SubjectRow[], groups.data as GroupRow[], prereqs.data as PrereqRow[]);
      const key = cacheKey(viewer.userId, chosen);
      const local = readCache(key);
      const fromLocal = local ? sanitizePlan(curriculum, local.plan) : null;
      const row = saved?.data as PlanRow | null | undefined;
      extrasKnown = !!row && "extras" in row;
      const fromAccount = row
        ? sanitizePlan(curriculum, { current: row.current_period, until: row.until_period, maxCredits: row.max_credits, done: row.done, pins: row.pins, extras: row.extras })
        : null;
      // O período e as disciplinas do perfil só valem para o curso do próprio aluno.
      const own = viewer.course === chosen;
      const fresh = () => defaultPlan(curriculum, own ? viewer.period : null, own ? viewer.enrolled : []);

      let plan: PlanState;
      let unsent = false;
      if (!viewer.userId) {
        plan = fromLocal ?? fresh();
      } else if (fromLocal && !local!.synced) {
        // Mudanças que não chegaram ao banco na última visita: valem elas, e são enviadas agora.
        plan = fromLocal;
        unsent = true;
      } else if (fromAccount) {
        plan = fromAccount;
      } else {
        // Primeira vez com conta: aproveita o plano montado antes de entrar, se houver.
        const visitorKey = cacheKey(null, chosen);
        const visitor = readCache(visitorKey);
        const fromVisitor = visitor ? sanitizePlan(curriculum, visitor.plan) : null;
        if (fromVisitor) {
          plan = fromVisitor;
          unsent = true;
          writeCache(visitorKey, null);
          writeCache(key, { plan, synced: false });
        } else {
          plan = fresh();
        }
      }

      // Sempre há uma carga máxima (planos antigos podem ter sido salvos "sem limite").
      plan = { ...plan, maxCredits: Math.min(plan.maxCredits ?? DEFAULT_MAX_CREDITS, DEFAULT_MAX_CREDITS) };

      set({
        status: "ready",
        courses,
        course: chosen,
        curriculum,
        plan,
        history: [],
        save: !viewer.userId ? "local" : unsent ? "saving" : "saved",
      });
      if (unsent) schedulePush();
    },

    change: (fn) => {
      const { curriculum, plan, history } = get();
      if (!curriculum || !plan) return;
      const next = fn(withExtras(curriculum, plan), plan);
      if (samePlan(next, plan)) return;
      store(next, [...history.slice(-49), plan]);
    },

    undo: () => {
      const { history, plan } = get();
      if (!plan || !history.length) return;
      store(history[history.length - 1], history.slice(0, -1));
    },

    reset: () => {
      const { viewer, course } = get();
      // "Minhas disciplinas" descrevem o período do perfil: só entram se o plano está nele.
      get().change((cur, plan) => defaultPlan(cur, plan.current, viewer.course === course && viewer.period === plan.current ? viewer.enrolled : []));
    },

    retry: () => {
      if (get().save !== "error") return;
      set({ save: "saving" });
      void push();
    },
  };
});
