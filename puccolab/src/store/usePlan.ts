"use client";

import { create } from "zustand";
import { createClient } from "@/lib/supabase/client";
import { useStore } from "@/store/useStore";
import {
  applyCompleted,
  completedChanges,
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
  /** "Matérias já cursadas" do aluno (códigos): o fluxograma do curso dele marca exatamente estas. */
  completed: string[];
};

/**
 * O fluxograma salva só quando a pessoa pede (botão Salvar). saved: igual ao que está guardado;
 * dirty: tem mudança não salva; saving: enviando; error: o envio falhou (continua não salvo).
 * Salvar exige conta: visitante monta o fluxograma, mas para salvar precisa entrar.
 */
export type SaveStatus = "saved" | "dirty" | "saving" | "error";

type PlanRow = { current_period: number; until_period: number; max_credits: number | null; done: unknown; pins: unknown; extras?: unknown };

type State = {
  status: "loading" | "ready" | "error";
  /** Cursos que já têm currículo. */
  courses: string[];
  /** Curso em exibição; null quando o curso do aluno ainda não tem currículo. */
  course: string | null;
  curriculum: Curriculum | null;
  plan: PlanState | null;
  /** O plano como está guardado (na conta ou no navegador): base para saber o que falta salvar. */
  saved: PlanState | null;
  /** Planos anteriores, do mais antigo ao mais recente, para desfazer. */
  history: PlanState[];
  save: SaveStatus;
  viewer: PlanViewer;
  /** Carrega o currículo e o plano; `course` troca o curso em exibição. */
  open: (viewer: PlanViewer, course?: string) => Promise<void>;
  /** Aplica uma mudança ao plano e guarda a versão anterior (para desfazer). Não salva. */
  change: (fn: (cur: Curriculum, plan: PlanState) => PlanState) => void;
  /** Salva o plano atual (na conta ou no navegador). Devolve se deu certo. */
  saveNow: () => Promise<boolean>;
  /** Descarta o que não foi salvo: volta ao plano guardado. */
  discard: () => void;
  /** Visitante indo entrar para salvar: guarda o plano no navegador, para voltar depois do login. */
  keepDraft: () => void;
  undo: () => void;
  /** Volta ao plano padrão do período atual (sem marcações nem escolhas). */
  reset: () => void;
  /** Tenta enviar de novo depois de um erro. */
  retry: () => void;
};

/** Há mudança no fluxograma que ainda não foi salva? */
export const hasUnsaved = (s: { save: SaveStatus }) => s.save === "dirty" || s.save === "error";

// ---------- Cópia no navegador ----------
// Salvar exige conta. Sem conta, aqui fica só o rascunho de quem foi entrar para salvar
// (keepDraft): depois do login ele volta como "não salvo". Com conta, guarda uma cópia do que foi
// salvo. Versões antigas do site deixavam aqui mudanças que não chegaram ao banco (synced: false):
// elas voltam como "não salvas", para a pessoa decidir.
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

const NOBODY: PlanViewer = { userId: null, course: null, period: null, enrolled: [], completed: [] };
let openCount = 0;

/** O fluxograma está ligado às "Matérias já cursadas": aluno com conta, vendo o próprio curso. */
const linked = (viewer: PlanViewer, course: string) => !!viewer.userId && viewer.period !== null && viewer.course === course;
/** O banco já tem a coluna course_plans.extras (o plano lido veio com ela, ou um envio com ela deu certo). */
let extrasKnown = false;

/**
 * Fluxograma: o currículo do curso (tabelas course_*, 0021) e o plano de quem está vendo.
 * O plano de quem tem conta fica em course_plans; o de visitante, só no navegador.
 */
export const usePlan = create<State>()((set, get) => {
  /** Envia o plano atual para a conta. Devolve se deu certo. */
  async function push(): Promise<boolean> {
    const { plan, course, viewer } = get();
    if (!plan || !course || !viewer.userId) return false;
    // A coluna extras veio na 0022. Enquanto o plano não tem disciplina de fora, ela não é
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
    const now = get();
    // Trocou de curso ou de conta enquanto enviava: o resultado não vale para a tela atual.
    if (now.course !== course || now.viewer.userId !== viewer.userId) return !error;
    if (error) {
      set({ save: "error" });
      return false;
    }
    if (sendExtras) extrasKnown = true;
    writeCache(cacheKey(viewer.userId, course), { plan, synced: true });
    writeCache(cacheKey(null, course), null); // o plano de visitante, se havia, já foi para a conta
    // Mudou de novo enquanto enviava: o que foi salvo é a base, e o resto continua não salvo.
    set({ saved: plan, save: now.plan && !samePlan(now.plan, plan) ? "dirty" : "saved" });
    return true;
  }

  /**
   * Depois de salvar o fluxograma do próprio curso: o "Estou no" vira o período do perfil e as
   * disciplinas marcadas e desmarcadas como cursadas vão para "Matérias já cursadas".
   */
  async function afterSave() {
    const { plan, course, curriculum, viewer } = get();
    if (!plan || !course || !curriculum || !linked(viewer, course)) return;
    const store = useStore.getState();
    await store.setMyPeriod(plan.current);
    const known = new Set(store.subjects.map((x) => x.code));
    const { add, remove } = completedChanges(curriculum, plan, new Set(store.completed.map((c) => c.code)));
    // disciplina de fora com código inventado não está no catálogo: fica só no fluxograma
    await store.syncCompleted(
      add.filter((a) => known.has(a.code)),
      remove.filter((code) => known.has(code)),
    );
  }

  /** Troca o plano na tela (sem salvar). */
  function store(plan: PlanState, history: PlanState[]) {
    const { saved } = get();
    set({ plan, history, save: saved && samePlan(plan, saved) ? "saved" : "dirty" });
  }

  return {
    status: "loading",
    courses: [],
    course: null,
    curriculum: null,
    plan: null,
    saved: null,
    history: [],
    save: "saved",
    viewer: NOBODY,

    open: async (viewer, course) => {
      const ticket = ++openCount;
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
      if (!chosen) return set({ status: "ready", courses, course: null, curriculum: null, plan: null, saved: null, history: [], save: "saved" });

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

      // `base`: o que está guardado; `plan`: o que aparece. Diferentes = há o que salvar.
      let base: PlanState;
      let plan: PlanState;
      if (!viewer.userId) {
        // Visitante não salva: o que ele montou antes de ir entrar (keepDraft) volta como não salvo.
        base = fresh();
        plan = fromLocal ?? base;
      } else {
        base = fromAccount ?? fresh();
        plan = base;
        const visitor = readCache(cacheKey(null, chosen));
        const fromVisitor = visitor ? sanitizePlan(curriculum, visitor.plan) : null;
        if (fromVisitor) {
          // Montou antes de entrar e foi entrar para salvar: o rascunho vale (falta salvar na conta).
          plan = fromVisitor;
        } else if (fromLocal && !local!.synced) {
          // Mudanças de uma versão antiga do site que não chegaram ao banco: voltam como não salvas.
          plan = fromLocal;
        }
      }

      // Sempre há uma carga máxima (planos antigos podem ter sido salvos "sem limite").
      const capped = (p: PlanState): PlanState => ({ ...p, maxCredits: Math.min(p.maxCredits ?? DEFAULT_MAX_CREDITS, DEFAULT_MAX_CREDITS) });
      base = capped(base);
      plan = capped(plan);
      // O fluxograma do próprio curso mostra como cursado o que está em "Matérias já cursadas".
      if (linked(viewer, chosen)) {
        const done = new Set(viewer.completed);
        base = applyCompleted(curriculum, base, done);
        plan = applyCompleted(curriculum, plan, done);
      }

      set({
        status: "ready",
        courses,
        course: chosen,
        curriculum,
        plan,
        saved: base,
        history: [],
        save: samePlan(plan, base) ? "saved" : "dirty",
      });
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

    saveNow: async () => {
      const { plan, course, viewer, save } = get();
      if (!plan || !course) return false;
      if (save === "saving") return false;
      // Salvar exige conta: visitante usa keepDraft e vai entrar.
      if (!viewer.userId) return false;
      set({ save: "saving" });
      const ok = await push();
      if (ok) await afterSave();
      return ok;
    },

    keepDraft: () => {
      const { plan, course, viewer } = get();
      if (plan && course && !viewer.userId) writeCache(cacheKey(null, course), { plan, synced: false });
    },

    discard: () => {
      const { saved, course, viewer } = get();
      if (!saved) return;
      if (course && !viewer.userId) writeCache(cacheKey(null, course), null);
      set({ plan: saved, history: [], save: "saved" });
    },

    retry: () => {
      if (get().save === "error") void get().saveNow();
    },
  };
});
