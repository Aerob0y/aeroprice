/**
 * The app shell. Holds the model state (with undo), sends it to the engine in the
 * background, and shows one tab per part of the model.
 */
import { withPackTemplate } from "./packTemplate.js";
import { WACC_SCENARIOS } from "./waccScenarios.js";
import { ReferenceChecksPage } from "./components/ReferenceChecks.js";
import { ExplainerView } from "./components/Explainer.js";
import { REFERENCE_RESULTS } from "../graphing/referenceChecks.js";
import type { TimelineStep } from "../graphing/timeline.js";
import { ChartExportContext, chartStyleOf } from "./chartStyle.js";
import { chartNameEdits, chartNameLines, chartNamesOf } from "./chartNames.js";
import { withDerivedInputs } from "./derived.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isFreeChart, isSection, type ChartSpec } from "../contracts/chart.js";
import { withKeptOptions } from "../calc/keep.js";
import { KeyChartsPage } from "./components/KeyCharts.js";
import { AppState, applyEdit, emptyState, KeptOptionSchema, openAppState, toModelState, type Edit } from "../state/app.js";
import { CPI_NODE, fromAddress, toAddress } from "../graphing/options.js";
import { distinctValues } from "../graphing/views.js";
import { isPlainAero, saveAero, savePlainAero } from "../storage/aero.js";
import { DataTab } from "./components/DataTab.js";
import { BrandingPanel } from "./components/BrandingPanel.js";
import { brandVars, chrome, presentedName } from "./presentation.js";
import { ExcelDialog } from "./components/ExcelDialog.js";
import { WhatIf } from "./components/Sandbox.js";
import { WindowReportPage } from "./components/WindowReport.js";
import { MoneyCarriedPage } from "./components/MoneyCarried.js";
import { ReferenceAirportsPage } from "./components/ReferenceAirports.js";
import { emptyWhatIf, inputVersions, type WhatIfDraft } from "./whatIf.js";
import { resetEdits } from "./reset.js";
import { PricingBridgeView } from "./components/PricingBridge.js";
import { defaultSpec, Explorer } from "./components/Explorer.js";
import { ParametersView } from "./components/ParametersView.js";
import { useVersionBar } from "./components/Views.js";
import { HowItWorks } from "./components/HowItWorks.js";
import { ChartPage, VersionSwapBox } from "./components/ChartPage.js";
import { IsolatePanel } from "./components/Isolate.js";
import { assetNamesOf, emptyIsolate, fullName, isolateNote, isolateMix, isolateSections, mergeIsolated, type IsolateDraft } from "./isolate.js";
import { hasPage, OVERVIEW, type OtherTab } from "./chartPage.js";
import { settingFieldId } from "./checks.js";
import { SavedViewPanel, StepChartView, type StoryContext } from "./components/Story.js";
import { OverviewPage } from "./components/Overview.js";
import { Menu } from "./components/Menu.js";
import { versionedDatasets } from "../graphing/bridge.js";
import { BUNDLED_AIRPORTS, bundledAppState, bundledResults, southlakeAppState, southlakeCsvUrls, templateXlsxUrl } from "./southlake.js";
import { exploreDatasets, parseStoryTab, savedViewOf, WHATIF_CAPEX_TOOLS, storyTab, topic, topicOf, TOPICS, upgradeTab, type TopicId } from "./story.js";
import { nzRegulationOn, NZ_REGULATION, readFolds, writeFolds, type SettingsFold } from "./settingsGroups.js";
import { dataMenuItems, packDownloads, pageAllowed, LANDING_EXAMPLES, ABOUT_STEPS, ABOUT_PRINCIPLES, landingOffer, openingTab, opensOnLanding, statusLine, type FileAction } from "./fileMenu.js";
import type { BundledAirport } from "./southlake.js";
import { useEngine } from "./useEngine.js";
import { ReasonsContext } from "./reasons.js";
import { nodeReads } from "./drill.js";
import { OpenShareDialog, ShareDialog } from "./components/ShareDialogs.js";
import { reviewerModel, shareableCharts, withSigningKey } from "./share.js";
import type { Audience } from "../storage/share.js";
import { DemandContext, demandable, isOnDemand, slowestSteps } from "./demand.js";
import { saveWhatIfEdits } from "./capexWhatIf.js";
import { waccEdits, waccFromEdits } from "./wacc.js";
import { inputVersionOf } from "../calc/pricings.js";
import { modelYears } from "./periodFlags.js";
import { addPlanEdits, deletePlanEdits, planLines, renamePlanEdits, setPlanEdits, startPlansEdits } from "./periodPlans.js";
import { PeriodPlansPage } from "./components/PeriodPlans.js";
import { recordSet, reproduceCheck } from "./reproduce.js";
import { chargedToEdits, compareEdits, copyEdits, inputChoices, makeBaseEdits, newOptionEdits, PAGE_INPUT, pathEdits, planEdits, pricingsOf, renameEdits, showEdits, startPricingsSource, swapEdits, waccText } from "./pricings.js";
import { specOnLines, mergeRepeatsEdits, NODE_INPUT, renameInputVersionEdits, versionLines, type VersionLines } from "./inputVersions.js";
import { mergeSwapped, swapLines, swapMix } from "./versionSwap.js";
import { compareGroups, compareSection, versusLines, versusMix, type Versus } from "./versus.js";
import { VersionsPage } from "./components/Pricings.js";
import { ChargedPrices } from "./components/ChargedPrices.js";
import { chargedEdits, PAST_PRICES_SOURCE, unversionEdits } from "./chargedPrices.js";
import { capexEditLabel, type RunMix } from "../contracts/run.js";
import type { Table } from "../contracts/table.js";
import { nodeTitle } from "./names.js";
import { actualYears, unpricedInputRows } from "./actuals.js";
import { warningList } from "./warnings.js";
import { GEAR_PAGES, itemTab, opensPage, placeOf, type SecondChart, type TopicPart } from "./next.js";
import { PagesBar, PlacesNav, ScenarioSwitch } from "./components/next/Shell.js";
import { NextHome } from "./components/next/NextHome.js";
import { SiteMap } from "./components/next/SiteMap.js";
import { TryActions, TryIt } from "./components/next/TryIt.js";
import { canTryIt, TRIAL, trialMix, trialName, type Growth } from "./tryIt.js";
import { PeriodsContext } from "./periodShade.js";
import { periodSpans } from "../graphing/categoryPrices.js";
import { EffectCard } from "./components/next/EffectCard.js";
import { TiltPage } from "./components/next/TiltPage.js";
import { WarningsFlag } from "./components/WarningsFlag.js";
import { readLook, writeLook, type Look } from "./pages/look.js";
import { openingPage, pageOf, pageTab, SHOWN_AS_PRICE, shownTab, type PageTab } from "./pages/pages.js";
import { scenarioGroups, type Workspace } from "./pages/workspace.js";
import { pricedPeriods } from "./pages/trial.js";
import { ClassicRow, FrameBar, FrameStatus, PHONE_BELOW, useNarrower, usePageArea } from "./components/pages/Frame.js";
import { TrialRow } from "./components/pages/Answer.js";
import { PagesApp, PagesFoot } from "./components/pages/PagesApp.js";
import { useTrial } from "./components/pages/useTrial.js";
import { browserStore, canReload, pickWithHandles, recentLabel, recentRecord, reloadFiles, type RecentFiles } from "./recentFile.js";

export const ENGINE_VERSION = "0.3.0";

type Tab = PageTab | "home" | "sitemap" | "tilt" | "tiltdep" | "start" | "about" | "data" | "versions" | "periods" | "overview" | "flow" | `st:${string}` | `ds:${string}` | "keycharts" | "whatif" | "airports" | "window" | "carried" | "reference" | "explainer" | "settings" | "audit";

export function App() {
  // The page address holds the tab and the chart shown on it (GRA-OPT-003), so a link or a reload opens it as it was.
  const [address] = useState(() => fromAddress(typeof location === "undefined" ? "" : location.hash));
  // The app opens on the landing page with no model (UI-003), unless the address names another tab.
  const [loaded, setLoaded] = useState(() => !opensOnLanding(address.tab));
  const [history, setHistory] = useState<AppState[]>(() => [loaded ? southlakeAppState() : emptyState("No model loaded")]);
  const state = history[history.length - 1]!;
  // UI-PG-RULE-020: how many times the model has changed, a change taken back counted too.
  const changes = useRef({ state, n: 0 });
  if (changes.current.state !== state) changes.current = { state, n: changes.current.n + 1 };
  // Addresses from before the stories ("views", "charts") open their new tabs (UI-STORY-005).
  // The pages UI or the classic one (UI-PG-001), kept in this browser.
  const lookStore = typeof window !== "undefined" ? window.localStorage : undefined;
  const [look, setLook] = useState<Look>(() => readLook(lookStore));
  const pages = look === "pages";
  const [tabAsked, setTab] = useState<Tab>(() => {
    // The trial Traffic page became the Traffic tab (UI-LAB-001).
    if (address.tab?.startsWith("pg:")) return shownTab(look, address.tab) as Tab;
    const t = address.tab ? upgradeTab(address.tab === "lab:traffic" ? storyTab("traffic", 1) : address.tab) : null;
    if (t && parseStoryTab(t)) { const p = parseStoryTab(t)!; return storyTab(p.topic, p.step); }
    return t && /^(home|sitemap|tilt|tiltdep|versions|periods|window|carried|reference|explainer|start|about|data|overview|flow|keycharts|whatif|airports|settings|audit|ds:.+)$/.test(t) ? (t as Tab) : "start";
  });
  // Each look draws its own pages, and the classic ones either can show (UI-PG-003).
  const tab = shownTab(look, tabAsked) as Tab;
  const [selected, setSelected] = useState<string | null>(null);
  const [specs, setSpecs] = useState<Record<string, ChartSpec>>(() => (address.spec && address.tab === `ds:${address.spec.node}` ? { [address.spec.node]: address.spec } : {}));
  const shownSpec = tab.startsWith("ds:") ? (specs[tab.slice(3)] ?? null) : null;
  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.history?.replaceState === "function") window.history.replaceState(null, "", toAddress(tab, shownSpec));
  }, [tab, shownSpec]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Warnings closed on the flag (UI-WARN-001), for this browser session only.
  const [closedWarnings, setClosedWarnings] = useState<Set<string>>(() => new Set());
  const [dialog, setDialog] = useState<"save" | "open" | "templates" | "excel" | "openShare" | `share:${Audience}` | null>(null);
  const [openFile, setOpenFile] = useState<File | null>(null);

  // Keyed on what the model is built from, so keeping a signing key (STO-SIGNKEY-001) does not recalculate.
  const { model, raw, status } = useMemo(() => toModelState(state), [state.sources, state.settings, state.scenarios]);
  // Pricings (CALC-PRICING-001): what each pricing is made of, and the pricings file's error, if any.
  const pricingList = useMemo(() => pricingsOf(raw), [raw]);
  // The named pricing periods plans (UI-OPT-002) and the pricings that choose each.
  const plans = useMemo(() => planLines(raw, pricingList), [raw, pricingList]);
  const pricingsError = status.pricings?.issues.find((i) => i.level === "error")?.message ?? null;
  const yearEndMonth = Number(state.settings.yearEndMonth) || undefined;
  const sourceNote = `aeroprice, ${state.name}, engine ${ENGINE_VERSION}`;
  // Ratios and colours for every chart from the optional chart_style input file (GRA-STYLE-001 to 004).
  // What charts call each scenario and version (UI-CNAME-001 to 003).
  const nameLines = useMemo(() => chartNameLines(raw), [raw]);
  const chartNames = useMemo(() => chartNamesOf(nameLines), [nameLines]);
  const scenarioNames = useMemo(() => new Set(nameLines.flatMap((l) => [l.name, l.typed || l.auto])), [nameLines]);
  const chartExport = useMemo(() => ({ style: chartStyleOf(state.sources), sourceNote, names: chartNames, scenarios: scenarioNames, share: 0.58 }), [state.sources, sourceNote, chartNames, scenarioNames]);
  const { result, busy, settled, runMixes, seed, demand, clear: clearResults } = useEngine(model);
  const versioned = useMemo(() => versionedDatasets(model.datasets), [model]);

  // A reviewer file (UI-SHARE-004) opens read-only: who sent it and their key id; null for an ordinary model.
  const [readOnly, setReadOnly] = useState<{ from: string; keyId: string } | null>(null);
  const READ_ONLY = "This is a read-only reviewer file: it can't be changed or saved.";
  const apply = (e: Edit) => {
    if (readOnly) { setNotice(READ_ONLY); return; }
    try {
      setError(null);
      setHistory((h) => [...h.slice(-49), applyEdit(h[h.length - 1]!, e, new Date().toISOString())]);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  // Several edits as one undo step.
  const applyAll = (edits: readonly Edit[]): string | null => {
    if (readOnly) return READ_ONLY;
    try {
      const at = new Date().toISOString();
      const next = edits.reduce((s, e) => applyEdit(s, e, at), state);
      setHistory((h) => [...h.slice(-49), next]);
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : String(err);
    }
  };
  // The what-if sandbox (UI-SANDBOX-001): kept in memory across tabs, never in the model; a new model starts it afresh.
  const [sandbox, setSandbox] = useState<WhatIfDraft>(emptyWhatIf);
  // Isolate on Revenue and Prices (UI-ISO-001, 002): kept in the save file (STO-ISO-001); a read-only reader's own
  // choices stay in the page's memory.
  const [localIsolate, setLocalIsolate] = useState<IsolateDraft | null>(null);
  // Presentation mode (UI-PRES-001): the airport's look, without the Data menu, editing or Explore. Off for a new model.
  const [presenting, setPresenting] = useState(false);
  const show = chrome(presenting);
  const present = (on: boolean) => {
    setPresenting(on);
    if (on && (tab === "data" || tab === "settings" || tab === "audit" || tab.startsWith("ds:"))) setTab(openingTab("open"));
  };
  useEffect(() => {
    if (!presenting) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPresenting(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [presenting]);
  const replace = (s: AppState) => {
    setPresenting(false);
    // Another file: nothing of the last one stays on screen while this one is priced (UI-PG-055).
    clearResults();
    setHistory([s]);
    setReadOnly(null);
    setSandbox(emptyWhatIf());
    setLocalIsolate(null);
    trialState.reset();
    setNotice(null);
    setSpecs({});
    setSelected(null);
    setLoaded(true);
  };
  const load = (s: AppState, next: Tab, note?: string) => {
    replace(s);
    setNotice(note ?? null);
    setTab(next);
  };
  // A demo opens with its prebuilt results (UI-005), so it is not recalculated; without them it is calculated as usual.
  const openDemo = async (id: BundledAirport) => {
    const results = await bundledResults(id);
    if (results) seed(results);
    load(bundledAppState(id), openingTab("demo"));
  };
  // The Data menu (UI-004) and Pack's downloads (UI-NEXT-002): every way to start, open or save a model, export or share it.
  const fileAction = (a: FileAction) => {
    if (a.kind === "go") setTab(a.tab);
    else if (a.kind === "new") load(emptyState(), openingTab("new"));
    else if (a.kind === "demo") void openDemo(a.id);
    else if (a.kind === "share") setDialog(`share:${a.audience}`);
    else setDialog(a.kind);
  };

  // The tab bar follows the model's logic chain (UI-001): Overview, How it works (UI-FLOW-003), eight story tabs, Key charts. Each story tab has
  // guided steps and an Explore switch over its datasets (UI-STORY-001, UI-STORY-003), and reopens where it was left.
  const engineResults = result?.results;
  // Input tables as charts see them, with each dataset's derived facts (UI-DERIVED-002).
  const results = useMemo(() => withDerivedInputs(engineResults ?? {}, state.sources), [engineResults, state.sources]);
  // Nodes built on demand (ENG-026) are listed once the results they are built from are in.
  const datasets = exploreDatasets([...Object.keys(results), ...demandable(results)]);
  // The Explore tab of an on-demand node, and Key charts drawn from one, ask for it (UI-DEMAND-001).
  const demandedHere = tab.startsWith("ds:") ? [tab.slice(3)] : tab === "keycharts" ? state.charts.flatMap((c) => (isFreeChart(c) ? [c.node] : [])) : [];
  useEffect(() => {
    const wanted = demandedHere.filter(isOnDemand);
    if (wanted.length) demand(wanted);
  }, [demand, demandedHere.join("\n")]);
  const story = parseStoryTab(tab);
  // Another tab shown in the chart page's Compare panel (UI-NEXT-015); it stays while other tabs are opened.
  const [otherTab, setOtherTab] = useState<OtherTab | null>(null);
  // What stands beside each page's chart (UI-NEXT-015); it too stays from page to page.
  const [second, setSecond] = useState<SecondChart>("price");
  const [chartsBar, setChartsBar] = useState<HTMLElement | null>(null);
  const currentTopic: TopicId | null = story ? story.topic : tab.startsWith("ds:") ? topicOf(tab.slice(3)) : null;
  const [lastTab, setLastTab] = useState<Partial<Record<TopicId, Tab>>>({});
  // A chart picked on the site map, for the page it opens (UI-SITE-001).
  const [trying, setTrying] = useState(false);
  const [openOn, setOpenOn] = useState<string | undefined>(() => (opensPage(tab) ? OVERVIEW : undefined));
  const open = (t: Tab, chart?: string) => {
    setOpenOn(chart);
    setTrying(false);
    const p = parseStoryTab(t);
    const id = p ? p.topic : t.startsWith("ds:") ? topicOf(t.slice(3)) : null;
    if (id) setLastTab((l) => ({ ...l, [id]: t }));
    setTab(t);
    if (typeof window !== "undefined" && typeof window.scrollTo === "function" && p) window.scrollTo(0, 0);
  };
  // From the menu, Home and the site map a page opens on its Overview (UI-NEXT-027); a link to one chart opens that chart.
  const openPage = (t: Tab, chart?: string) => open(t, chart ?? (opensPage(t) ? OVERVIEW : undefined));
  const openTopic = (id: TopicId) => { const last = lastTab[id] && placeOf(lastTab[id])?.item; openPage((last ? itemTab(last) : storyTab(id, 1)) as Tab); };
  // The input a page is about, if any: its pages show that input's own versions (UI-VER-002).
  const pageInput = currentTopic ? PAGE_INPUT[currentTopic] ?? null : null;
  const { pick, bar, setPick: setScenarios, label: versionLabel, list: versionList } = useVersionBar(results, model.datasets.versions, state.name, null);
  // The base compared with itself on another version of one input (UI-NEXT-026), on Home and the chart pages. What changed
  // steps between two scenarios, and the pages with their own pickers compare scenarios, so there the scenario stays.
  // It lasts until another scenario is compared with, here or on a page's own picker.
  const [versus, setVersus] = useState<{ model: string; over: string | null; at: Versus } | null>(null);
  const setPick: typeof setScenarios = (p) => { setVersus(null); setScenarios(p); };
  const versusHere = tab === "home" || (!!story && story.topic !== "changes" && hasPage(story.topic));
  const versusOf = useMemo(() => versusLines(raw, pick.version), [raw, pick.version]);
  const versusAt = versusHere && versus?.model === state.name && versus.over === pick.baseline ? versus.at : null;
  const asked = useMemo<{ mix: RunMix | null; error: string | null }>(() => {
    try { return { mix: versusMix(raw, pick.version, versusOf, versusAt, chartNames.of), error: null }; } catch (e) { return { mix: null, error: e instanceof Error ? e.message : String(e) }; }
  }, [raw, pick.version, versusOf, versusAt, chartNames]);
  const vsKey = asked.mix ? JSON.stringify(asked.mix) : "";
  const [vsRun, setVsRun] = useState<{ key: string; model: unknown; results: Record<string, Table> | null; error: string | null }>({ key: "", model: null, results: null, error: null });
  useEffect(() => {
    if (!asked.mix) return;
    let live = true;
    void runMixes("versus", [asked.mix], Object.keys(nodeReads(model.datasets)).filter((n) => !isOnDemand(n))).then((m) => {
      if (!live || m.cancelled) return;
      const run = m.runs[0], failed = run ? Object.entries(run.errors)[0] : undefined;
      setVsRun({ key: vsKey, model, results: run?.results ?? null, error: m.error ?? (failed ? `${nodeTitle(failed[0])}: ${failed[1]}` : null) });
    });
    return () => { live = false; };
  }, [vsKey, model, runMixes]); // eslint-disable-line react-hooks/exhaustive-deps
  const vsDone = !!asked.mix && vsRun.key === vsKey && vsRun.model === model;
  const vsLabel = asked.mix?.label ?? null;
  // What Home and the chart pages draw: while the run is on its way, the base alone.
  const seen = useMemo(() => (vsDone && vsRun.results ? mergeSwapped(results, vsRun.results) : results), [vsDone, vsRun, results]);
  const seenPick = useMemo(() => (vsLabel ? { version: pick.version, baseline: vsDone && vsRun.results ? vsLabel : null } : pick), [vsLabel, vsDone, vsRun, pick]);
  // Try it on Passengers (UI-TRY-001): what is typed stays while the model and the scenario do, in the page's memory only.
  const [trial, setTrial] = useState<{ model: string; version: string; growth: Growth }>({ model: "", version: "", growth: {} });
  const canTry = !!story && canTryIt(tab);
  const takenNames = () => [...(raw.datasets.versions?.rows ?? []), ...(model.datasets.versions?.rows ?? []), ...(pricingList ?? []).map((x) => ({ Version: x.name }))].map((x) => String(x.Version)).concat((state.kept ?? []).map((k) => k.name), TRIAL);
  const tryOn = canTry && trying;
  const growth = useMemo<Growth>(() => (trial.model === state.name && trial.version === pick.version ? trial.growth : {}), [trial, state.name, pick.version]);
  const setTrialGrowth = (g: Growth) => setTrial({ model: state.name, version: pick.version, growth: g });
  const footGroups = useMemo(() => compareGroups({ lines: versusHere ? versusOf : [], scenarios: versionList.items, base: pick.version, section: compareSection(tab), compared: pick.baseline, versus: vsLabel ? versusAt : null }), [versusHere, versusOf, versionList.items, pick, tab, vsLabel, versusAt]);
  // The pages UI (UI-PG-005): one trial over every page, and the workspace the pages are handed.
  const page = pages ? pageOf(tab) : null;
  const phone = useNarrower(PHONE_BELOW);
  const keepMix = (name: string, mix: RunMix): string | null => {
    const option = KeptOptionSchema.parse({ name, base: pick.version, mix });
    // Said here, before the model changes, when this model cannot hold it.
    withKeptOptions(model, [option]);
    return applyAll([{ kind: "keepOption", option }]);
  };
  const [pickedPeriod, setPickedPeriod] = useState<string | null>(null);
  const trialState = useTrial({
    on: pages && loaded, model, shown: pick.version, against: pick.baseline, results, priced: versionList.items.map((i) => i.label), settled, ready: !busy, runMixes, taken: takenNames,
    save: readOnly || presenting ? null : keepMix,
    show: (version, baseline) => { setPick({ version, baseline }); setNotice(`Kept "${version}" as a scenario.`); },
    failed: setError,
  });
  const switchLook = (next: Look) => {
    writeLook(lookStore, next);
    setLook(next);
    // What only the other look shows is put away: a comparison with one input's version, and Try it.
    setVersus(null);
    setTrying(false);
    setTab(openingPage(next));
  };
  const area = usePageArea(tab);
  const detailShown = useCallback((t: string) => !(presenting && t === "airports") && !SHOWN_AS_PRICE.includes(t) && !(readOnly && t === "audit") && pageAllowed(t, !!readOnly), [presenting, readOnly]);
  const removeKept = (name: string) => {
    const from = (state.kept ?? []).find((k) => k.base === name);
    if (from) { setError(`"${from.name}" was made from "${name}", so remove it first.`); return; }
    const err = applyAll([{ kind: "dropKept", name }]);
    if (err) setError(err);
  };
  // The shown scenario's pricing periods, shaded behind every chart by year (UI-NEXT-008).
  const shadedPeriods = useMemo(() => periodSpans(results.prices, pick.version), [results.prices, pick.version]);
  // What the chosen pricing is made of, under the picker on the chart pages (UI-PRICING-002).
  const shownPricing = pricingList?.find((p) => p.name === pick.version) ?? null;
  // A change on the Pricings and versions page (UI-OPT-001): applied as one undo step to that pricing in place; only a
  // new option or a copy (which the reader asked for) is said and shown.
  const optionChange = (make: () => { edits: Edit[]; show: string }, from: string | null) => {
    try {
      const { edits, show } = make();
      const err = applyAll(edits);
      if (err) setError(err);
      else if (show !== from) {
        setPick({ version: show, baseline: from ?? pick.version });
        setNotice(`Made a new option, "${show}"${from ? ` from ${from}` : ""}. Rename it at the top of its column.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  // The reproduce check of each recorded set pricing (CALC-SET-001), worked out once per run.
  const setChecks = useMemo(() => new Map((state.setRecords ?? []).map((r) => [r.pricing, reproduceCheck(r, model, results.prices)])), [state.setRecords, model, results.prices]);
  // Reasons on judgement settings (UI-REASON-001), kept in the save file, shown by story steps and the Checks step.
  const reasonsCtx = useMemo(() => ({ reasons: state.reasons ?? {}, set: (key: string, text: string) => apply({ kind: "setReason", key, text }), allocators: model.datasets.allocators, editable: !presenting && !readOnly }), [presenting, readOnly, state.reasons, model.datasets.allocators]);
  const reads = useMemo(() => nodeReads(model.datasets), [model.datasets]);
  const isolate: IsolateDraft = (readOnly || presenting ? localIsolate : null) ?? (state.isolate as IsolateDraft | undefined) ?? emptyIsolate();
  const setIsolate = (d: IsolateDraft) => (readOnly || presenting ? setLocalIsolate(d) : apply({ kind: "setIsolate", isolate: d }));
  const assetNames = useMemo(() => assetNamesOf(state.sources.assets), [state.sources.assets]);
  // Isolate (UI-ISO-002): the chosen version priced with only what is picked, run beside the model.
  const isolateHere = !!story && (story.topic === "revenue" || story.topic === "prices");
  const isolateParts = useMemo(() => (isolateHere ? isolateSections(model, pick.version, assetNames) : []), [isolateHere, model, pick.version, assetNames]);
  const isoMix = isolateHere ? isolateMix(pick.version, isolate) : null;
  const isoKey = isoMix ? JSON.stringify(isoMix) : "";
  const [isoRun, setIsoRun] = useState<{ key: string; results: Record<string, Table> | null; error: string | null; running: boolean }>({ key: "", results: null, error: null, running: false });
  useEffect(() => {
    if (!isoMix) return;
    setIsoRun({ key: isoKey, results: null, error: null, running: true });
    const nodes = Object.keys(reads).filter((n) => !isOnDemand(n));
    let live = true;
    const timer = setTimeout(() => {
      void runMixes("isolate", [isoMix], nodes).then((m) => {
        if (!live || m.cancelled) return;
        const run = m.runs[0];
        const failed = run ? Object.entries(run.errors)[0] : undefined;
        setIsoRun({ key: isoKey, results: run?.results ?? null, error: m.error ?? (failed ? `${nodeTitle(failed[0])}: ${failed[1]}` : null), running: false });
      });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [isoKey, runMixes]); // eslint-disable-line react-hooks/exhaustive-deps
  const isoResults = useMemo(() => (isoMix && isoRun.key === isoKey && isoRun.results ? mergeIsolated(seen, pick.version, isoRun.results) : null), [isoKey, isoRun, seen, pick.version]); // eslint-disable-line react-hooks/exhaustive-deps
  const isolatePanel = isolateHere ? <IsolatePanel sections={isolateParts} draft={isolate} setDraft={setIsolate} version={pick.version} status={{ running: !!isoMix && (isoRun.key !== isoKey || isoRun.running), error: isoMix && isoRun.key === isoKey ? isoRun.error : null }} /> : null;
  // Looking at the shown pricing with other input versions (UI-LAB-013): picks kept only while that pricing is shown,
  // never saved, run beside the model; the chart draws the run with the pricing laid over it.
  const [swapState, setSwapState] = useState<{ pricing: string; picks: Record<string, string> }>({ pricing: "", picks: {} });
  const swapHere = !!story && !!shownPricing && !pageInput && hasPage(story.topic);
  const swapLinesNow = useMemo(() => (swapHere && shownPricing ? swapLines(raw, shownPricing.name) : []), [swapHere, raw, shownPricing]);
  const swapPicks = swapHere && swapState.pricing === shownPricing?.name ? swapState.picks : {};
  let swapProblem: string | null = null;
  let swMix: RunMix | null = null;
  try { swMix = swapHere && shownPricing ? swapMix(raw, shownPricing.name, swapLinesNow, swapPicks) : null; } catch (e) { swapProblem = e instanceof Error ? e.message : String(e); }
  const swKey = swMix ? JSON.stringify(swMix) : "";
  const [swRun, setSwRun] = useState<{ key: string; results: Record<string, Table> | null; error: string | null; running: boolean }>({ key: "", results: null, error: null, running: false });
  useEffect(() => {
    if (!swMix) return;
    setSwRun({ key: swKey, results: null, error: null, running: true });
    const nodes = Object.keys(reads).filter((n) => !isOnDemand(n));
    let live = true;
    const timer = setTimeout(() => {
      void runMixes("swap", [swMix], nodes).then((m) => {
        if (!live || m.cancelled) return;
        const run = m.runs[0];
        const failed = run ? Object.entries(run.errors)[0] : undefined;
        setSwRun({ key: swKey, results: run?.results ?? null, error: m.error ?? (failed ? `${nodeTitle(failed[0])}: ${failed[1]}` : null), running: false });
      });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [swKey, runMixes]); // eslint-disable-line react-hooks/exhaustive-deps
  const swResults = useMemo(() => (swMix && swRun.key === swKey && swRun.results ? mergeSwapped(results, swRun.results) : null), [swKey, swRun, results]); // eslint-disable-line react-hooks/exhaustive-deps
  const swapBox = swapHere && shownPricing && swapLinesNow.length ? (
    <VersionSwapBox
      pricing={shownPricing.name}
      lines={swapLinesNow}
      picks={swapPicks}
      pick={(dataset, v) => setSwapState({ pricing: shownPricing.name, picks: { ...swapPicks, [dataset]: v } })}
      reset={() => setSwapState({ pricing: "", picks: {} })}
      status={{ running: !!swMix && (swRun.key !== swKey || swRun.running), error: swapProblem ?? (swMix && swRun.key === swKey ? swRun.error : null) }}
    />
  ) : null;
  // UI-ACT-001, 002: the years history versions hold, and the input versions no pricing uses, for charts to draw.
  const actualByNode = useMemo(() => {
    const a = actualYears(raw);
    // Total Opex draws the opex forecast, which starts with the input years.
    return a["input:opex"] ? { ...a, opex_forecast: a["input:opex"] } : a;
  }, [raw]);
  const unpriced = useMemo(() => {
    const priced = new Set<string>();
    for (const n of ["input:traffic", "input:opex", "input:capex"]) for (const r of results[n]?.rows ?? []) priced.add(String(r.Version ?? ""));
    return unpricedInputRows(raw, [...priced]);
  }, [raw, results]);
  // UI-VER-004: what merging the repeated input versions would change; empty when each is held once.
  const repeats = useMemo(() => (tab === "versions" ? mergeRepeatsEdits(state, raw) : []), [tab, state, raw]);
  // UI-VER-002: a result with one version per real input version, named after it. Null for a result of no one input.
  const versionLinesOf = useMemo(() => {
    const cache = new Map<string, { table: Table; lines: VersionLines }>();
    return (node: string, table: Table): VersionLines | null => {
      const dataset = NODE_INPUT[node] ?? pageInput?.dataset;
      if (!dataset || !table.columns.some((c) => c.name === "Version")) return null;
      const had = cache.get(node);
      if (had?.table === table) return had.lines;
      // A comparison run beside the model is not a version of its own (UI-NEXT-026).
      const own = vsLabel ? { ...table, rows: table.rows.filter((r) => r.Version !== vsLabel) } : table;
      const priced = [...new Set(own.rows.map((r) => String(r.Version ?? "")))];
      const choices = inputChoices(raw, model.datasets.versions, priced, dataset);
      if (!choices) return null;
      const lines = versionLines(own, (v) => choices.find((c) => c.members.includes(v))?.label ?? v, unpriced[node]);
      cache.set(node, { table, lines });
      return lines;
    };
  }, [raw, model.datasets.versions, unpriced, pageInput?.dataset, vsLabel]);
  // What the shown scenario is made of, in the scenario switch (UI-NEXT-002).
  const madeOfShown = useMemo(() => (shownPricing ? swapLines(raw, shownPricing.name) : []), [raw, shownPricing]);
  const here = placeOf(tab);
  const ctx: StoryContext = {
    results: seen, pick: seenPick, runMixes, versioned, yearEndMonth, sourceNote, cpi: result?.results[CPI_NODE],
    extraRows: unpriced, versionLines: versionLinesOf, actualYears: actualByNode,
    nzRegulation: nzRegulationOn(state.settings),
    onExplore: (s) => { setSpecs((x) => ({ ...x, [s.node]: s })); open(`ds:${s.node}`); },
    onSave: (s) => { if (readOnly) { setNotice(READ_ONLY); return; } apply({ kind: "saveChart", chart: s }); setNotice(`Added "${s.title}" to ${pages ? "the pack" : "Key charts"}.`); },
    onSaveView: (kept) => { if (readOnly) { setNotice(READ_ONLY); return; } const v = vsLabel && kept.baseline === vsLabel ? { ...kept, baseline: null } : kept; apply({ kind: "saveChart", chart: v }); setNotice(`Added "${v.title}" (${v.baseline ? `${v.version} against ${v.baseline}` : v.version}) to ${pages ? "the pack" : "Key charts"}.`); },
    // A capex what-if kept as a new version, child of the one it came from (UI-CAPEX-WHATIF-002): one step, so one undo.
    onSaveWhatIf: (base, edits, name) => {
      if (readOnly) return READ_ONLY;
      try {
        const description = `Capex what-if on ${base}: ${edits.map((e) => capexEditLabel(e)).join("; ")}`;
        const steps = saveWhatIfEdits(state, pricingList ? raw : model, base, edits, name, description, pricingList);
        const at = new Date().toISOString();
        const next = steps.reduce((s, e) => applyEdit(s, e, at), state);
        setHistory((h) => [...h.slice(-49), next]);
        setNotice(`Saved the capex what-if as version "${name}".`);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    // A calculated WACC kept in a version's parameters for one pricing period (UI-WACC-002): one step, so one undo.
    onUseWacc: (version, fys, inputs, wacc, basis) => {
      if (readOnly) return READ_ONLY;
      try {
        // With pricings, the WACC goes into the parameters version the pricing uses (CALC-PRICING-002).
        const p = pricingList?.find((x) => x.name === version);
        const steps = waccEdits(state, p ? (inputVersionOf(p, "parameters") ?? version) : version, fys, inputs, wacc, basis, yearEndMonth ?? 6);
        const at = new Date().toISOString();
        const next = steps.reduce((s, e) => applyEdit(s, e, at), state);
        setHistory((h) => [...h.slice(-49), next]);
        return null;
      } catch (err) {
        return err instanceof Error ? err.message : String(err);
      }
    },
    go: (t) => open(t as Tab),
    reads,
    // Reference WACC scenarios from the optional wacc_scenarios input file (UI-WACC-004).
    waccScenarios: state.sources[WACC_SCENARIOS]?.raw,
    timeline: state.timeline ?? [],
    ...(readOnly ? {} : { onTimeline: (steps: TimelineStep[]) => { apply({ kind: "setTimeline", steps }); setNotice(steps.length ? "Saved the consultation timeline." : "Cleared the consultation timeline."); } }),
  };
  // What every page is handed (UI-PG-005).
  const pricedNow = useMemo(() => pricedPeriods(results.average_price, pick.version), [results.average_price, pick.version]);
  const ws: Workspace = {
    results, model, raw, shown: pick.version, against: pick.baseline, nameOf: chartNames.of, periods: pricedNow,
    // UI-PG-065: the period picked is kept from page to page, for as long as the scenario shown has it.
    period: pickedPeriod !== null && pricedNow.some((p) => p.period === pickedPeriod) ? pickedPeriod : null, pickPeriod: setPickedPeriod,
    ...trialState, apply, applyAll, undo: history.length > 1 && !readOnly && !presenting ? () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h)) : null,
    go: (t, chart) => openPage(t as Tab, chart), pack: (item) => (isFreeChart(item) ? ctx.onSave(item) : ctx.onSaveView?.(item)),
    ctx, phone, readOnly: !!readOnly, presenting, busy, source: sourceNote, step: changes.current.n,
  };
  // Under a dataset's own page (Explore): back to its topic's charts, and the topic's other datasets.
  const exploreBar = (id: TopicId) => (
    <div className="row explore-bar">
      <button className="link" onClick={() => openTopic(id)}>← {topic(id).name} charts</button>
      <Menu className="chart-picker" title={`${topic(id).name} datasets`} label={nodeTitle(tab.slice(3))} choices={datasets[id].map((n) => ({ key: n, label: nodeTitle(n), on: tab === `ds:${n}`, pick: () => open(`ds:${n}`) }))} />
    </div>
  );

  return (
    <div className={`${presenting ? "app presenting" : "app"}${pages ? " pg-app" : ""}`} style={presenting ? brandVars(state.branding) : undefined}>
      {/* One bar on top (UI-HEAD-001): name, the eight places, the settings and files menu. The scenarios sit at the bottom. */}
      {pages ? <FrameBar tab={tab} loaded={loaded} phone={phone} go={(t) => { setNotice(null); open(t as Tab); }}
        name={presenting ? <>{state.branding?.logo && <img src={state.branding.logo} alt="" />}{presentedName(state.branding, state.name)}</> : "aeroprice"} nameTitle={presenting ? "Price" : "Start page"} onName={() => (presenting ? open(openingTab("open")) : setTab("start"))}
        picks={{ groups: scenarioGroups(versionList.items, (state.kept ?? []).map((k) => k.name)), shown: pick.version, against: pick.baseline, nameOf: chartNames.of, show: (v) => { setVersus(null); versionList.choose(v); }, compare: (v) => { setVersus(null); versionList.compare(v); }, remove: readOnly || presenting ? null : removeKept }}
        more={[
          { key: "detail", label: "More detail", group: "pages", on: page?.id === "more", pick: () => open(pageTab("more")) },
          { key: "pack", label: "Pack", group: "pages", on: tab === "keycharts", pick: () => open("keycharts") },
          ...(show.dataMenu ? [
            ...GEAR_PAGES.filter((g) => pageAllowed(itemTab(g), !!readOnly)).map((g) => ({ key: g.name, label: g.name, group: "pages", on: tab === itemTab(g), pick: () => open(itemTab(g) as Tab) })),
            ...dataMenuItems(true, !!readOnly).map((d) => ({ key: d.label, label: d.label, group: d.group, disabled: d.disabled ?? false, pick: () => fileAction(d.action) })),
            { key: "classic", label: "Classic view", group: "look", pick: () => switchLook("classic") },
          ] : []),
        ]}
        exit={presenting ? () => present(false) : null}
        flag={show.warnings && result && <WarningsFlag list={warningList(result.report.warnings, nodeTitle)} closed={closedWarnings} setClosed={setClosedWarnings} />} />
      : <header className="topbar">
        {presenting
          ? <button className="brand brand-airport" title="Home" onClick={() => open(openingTab("open"))}>{state.branding?.logo && <img src={state.branding.logo} alt="" />}{presentedName(state.branding, state.name)}</button>
          : <button className={loaded ? "brand next-name" : "brand"} title="Start page" onClick={() => setTab("start")}>aeroprice</button>}
        {loaded && <PlacesNav tab={tab} open={(t, place) => { const id = parseStoryTab(t)?.topic; if (id && place.id !== "compare") openTopic(id); else openPage(t as Tab); }} />}
        {loaded && !presenting && <button className="new-view" onClick={() => switchLook("pages")}>New view</button>}
        {loaded && show.dataMenu && <Menu className="next-gear" title="Model and settings" label={<GearIcon />} active={tab === "audit" || GEAR_PAGES.some((g) => itemTab(g) === tab)} choices={[
          ...GEAR_PAGES.filter((g) => pageAllowed(itemTab(g) as Parameters<typeof pageAllowed>[0], !!readOnly)).map((g) => ({ key: g.name, label: g.name, group: "pages", on: tab === itemTab(g), pick: () => open(itemTab(g) as Tab) })),
          ...dataMenuItems(true, !!readOnly).map((d) => ({ key: d.label, label: d.label, group: d.group, disabled: d.disabled ?? false, pick: () => fileAction(d.action) })),
        ]} />}
        {!loaded && <span className="spacer" />}
        {/* How it works is under Results (UI-NEXT-002); Present is reached from Settings, and there is no Undo button. */}
        {presenting && <button className="undo" title="Exit presentation (Esc)" onClick={() => present(false)}>Exit</button>}
        {/* Engine warnings sit in a "!" flag at the far right, each closable (UI-WARN-001), not in banners. */}
        {loaded && show.warnings && result && <WarningsFlag list={warningList(result.report.warnings, nodeTitle)} closed={closedWarnings} setClosed={setClosedWarnings} />}
      </header>}
      {/* The pages UI (UI-PG-003, UI-PG-012): the trial where no answer panel stands, and the way back from a classic page. */}
      {pages && loaded && readOnly && <div className="pg-read-only">{`Read-only file from ${readOnly.from}`}</div>}
      {pages && loaded && !page?.answer && tab !== "start" && tab !== "about" && <TrialRow key={tab} ws={ws} />}
      {pages && loaded && !page && tab !== "start" && tab !== "about" && <ClassicRow tab={tab} go={(t) => openPage(t as Tab)} shown={detailShown}
        extra={tab === "keycharts" && show.dataMenu ? <Menu className="next-share" label="Share" choices={packDownloads(!!readOnly).map((d) => ({ key: d.label, label: d.label, disabled: d.disabled ?? false, pick: () => fileAction(d.action) }))} /> : undefined} />}
      {/* One light row under the menu: the place's pages (UI-NEXT-017). */}
      {!pages && loaded && <div className="next-sub"><PagesBar tab={tab} open={(t) => openPage(t as Tab)} shown={(t) => !(presenting && t === "airports")}
        extra={tab === "keycharts" && show.dataMenu ? <Menu className="next-share" label="Share" choices={packDownloads(!!readOnly).map((d) => ({ key: d.label, label: d.label, disabled: d.disabled ?? false, pick: () => fileAction(d.action) }))} /> : undefined} />
        {canTry && <TryActions on={tryOn} changed={Object.keys(growth).length > 0} toggle={() => setTrying(!tryOn)} reset={() => setTrialGrowth({})}
          suggest={() => trialName(pick.version, takenNames())}
          keep={readOnly || presenting ? null : (name) => {
            const mix = trialMix(pick.version, growth, name);
            if (!mix) return null;
            if (takenNames().includes(name)) return `There is already a scenario called "${name}".`;
            const err = applyAll([{ kind: "keepOption", option: KeptOptionSchema.parse({ name, base: pick.version, mix }) }]);
            if (err) return err;
            setTrying(false);
            setTrialGrowth({});
            setPick({ version: pick.version, baseline: name });
            setNotice(`Kept "${name}" as a scenario.`);
            return null;
          }} />}</div>}
      {error && <div className="issue error banner" onClick={() => setError(null)}><span>{error}</span><button className="banner-close" title="Close" aria-label="Close">×</button></div>}
      {notice && <div className="issue warning banner" onClick={() => setNotice(null)}><span>{notice}</span><button className="banner-close" title="Close" aria-label="Close">×</button></div>}
      {(asked.error ?? (vsDone ? vsRun.error : null)) && <div className="issue error banner">{asked.error ?? vsRun.error}</div>}
      {loaded && result?.error && <div className="issue error banner">Engine: {result.error}</div>}
      {loaded && result && Object.entries(result.report.errors).map(([n, m]) => <div key={n} className="issue error banner">{nodeTitle(n)}: {m}</div>)}
      {/* A chart page puts its charts here: a list down the side, or a row on a narrower screen (UI-NEXT-030). */}
      <div className={pages ? "next-body pg-area" : "next-body"} ref={area}>{loaded && <div className="next-rail" ref={setChartsBar} />}
      <main className={page ? "pg-main" : [loaded ? "next-look" : "", loaded && here ? "next-page" : "", tab === "flow" ? "how-main" : tab === "versions" ? "wide-main" : ""].filter(Boolean).join(" ") || undefined}><ChartExportContext.Provider value={chartExport}><PeriodsContext.Provider value={shadedPeriods}><DemandContext.Provider value={demand}><ReasonsContext.Provider value={reasonsCtx}>
        {page && loaded && <PagesApp page={page} ws={ws} detail={{ custom: state.customCharts, gear: show.dataMenu ? GEAR_PAGES : [], shown: detailShown }} />}
        {(tab === "start" || (!loaded && tab !== "about")) && <Landing onAction={fileAction} onOpen={(f) => { setOpenFile(f); setDialog("open"); }} onAbout={() => setTab("about")} />}
        {tab === "about" && <About onAction={fileAction} onHome={() => setTab("start")} />}
        {tab === "data" && !readOnly && <DataTab state={state} status={status} apply={apply} applyAll={applyAll} selected={selected} onSelect={setSelected} results={results} />}
        {tab === "flow" && <HowItWorks results={results} version={pick.version} setVersion={(v) => setPick({ version: v, baseline: pick.baseline })} go={(t) => open(t as Tab)} title={nodeTitle} />}
        {tab === "home" && loaded && <NextHome name={presenting ? presentedName(state.branding, state.name) : state.name} results={seen} pick={seenPick} shown={(t) => !(presenting && t === "airports")} go={(t) => openPage(t as Tab)} />}
        {tab === "sitemap" && loaded && <SiteMap results={results} custom={state.customCharts} shown={(t) => !(presenting && t === "airports")} gear={show.dataMenu ? GEAR_PAGES.filter((g) => pageAllowed(itemTab(g) as Parameters<typeof pageAllowed>[0], !!readOnly)) : []} go={(t, chart) => openPage(t as Tab, chart)} />}
        {loaded && (tab === "tilt" || tab === "tiltdep") && <TiltPage key={tab} view={tab === "tilt" ? "price" : "depreciation"} results={results} version={pick.version} parameters={results["input:parameters"]} runMixes={runMixes} />}
        {tab === "overview" && <OverviewPage results={results} version={pick.version} go={(t) => open(t as Tab)} model={model} />}
        {/* Tabs with a chart page open on it, at the step's chart (UI-LAB-001). */}
        {tryOn && <TryIt model={model} version={pick.version} average={results.average_price} actuals={actualByNode["input:traffic"]} growth={growth} setGrowth={setTrialGrowth} runMixes={runMixes} />}
        {!tryOn && story && hasPage(story.topic) && <ChartPage key={story.topic} topic={story.topic} step={story.step} openOn={openOn} ctx={swResults && swMix ? { ...ctx, results: swResults, pick: { version: swMix.label!, baseline: pick.version } } : isoResults ? { ...ctx, results: isoResults, pick: isolate.full ? { version: pick.version, baseline: fullName(pick.version) } : seenPick } : ctx} unsaved={vsLabel && seenPick.baseline === vsLabel ? vsLabel : null} swapBox={swapBox} overlay={!!swResults} mainCharts={state.mainCharts?.[story.topic]} keptCharts={state.keptCharts} customCharts={state.customCharts?.[story.topic]} isolate={isolatePanel} note={swResults && swMix ? `${swMix.label}, with ${pick.version} as priced laid over it, dashed.` : isoResults ? `${pick.version} isolated: ${isolateNote(isolateParts, isolate)}${isolate.full ? `. Compare shows ${fullName(pick.version)}.` : "."}` : null} versionLabel={swResults ? versionLabel : isoResults ? (v) => (v === pick.version ? `${versionLabel(v)} isolated` : versionLabel(v)) : versionLabel} setPick={setPick} keyCharts={{ list: state.charts, apply, editable: !readOnly && !presenting }} otherTab={otherTab} setOtherTab={setOtherTab}
          next={{ input: !!here?.place.dataset, second, setSecond, bar: chartsBar, part: here?.item.kind === "topic" ? (here.item as { part?: TopicPart }).part : undefined, effect: (years: readonly string[] | null) => here && <EffectCard place={here.place} raw={raw} hasPricings={!!pricingList?.length} pick={seenPick} swapped={vsLabel ? versusAt?.dataset ?? null : null} results={seen} runMixes={runMixes} years={years} /> }} />}
        {tab.startsWith("ds:") && show.explore && exploreBar(topicOf(tab.slice(3)))}
        {tab.startsWith("ds:") && (() => {
          const node = tab.slice(3);
          const table = results[node];
          if (!table) return <p className="hint">{result?.report.errors[node] ?? (isOnDemand(node) ? "Building this table…" : "No results for this yet.")}</p>;
          const spec = specs[node] ?? defaultSpec(table, node, nodeTitle(node));
          const explorer = <Explorer table={table} spec={spec} prices={results.prices} yearEndMonth={yearEndMonth} sourceNote={sourceNote} cpi={result?.results[CPI_NODE]} onChange={(s) => setSpecs({ ...specs, [node]: s })} onSave={(s) => apply({ kind: "saveChart", chart: { ...s, id: `${node}:${state.charts.length + 1}:${s.title}` } })} />;
          // Parameters: each in its own unit first (#9), then the free explorer.
          return node === "input:parameters" ? <>{<ParametersView table={table} node={node} />}{explorer}</> : explorer;
        })()}
        {tab === "keycharts" && (
          <KeyChartsPage
            charts={state.charts}
            pick={pick}
            template={state.packTemplate}
            onTemplate={readOnly || presenting ? undefined : (t) => setHistory((h) => withPackTemplate(h, t))}
            apply={apply}
            modelName={state.name}
            sourceNote={sourceNote}
            drawFree={(kept) => {
              const own = results[kept.node];
              // A kept chart of an input by version draws each real version once, as on its page (UI-VER-002).
              const lines = own && kept.series === "Version" && NODE_INPUT[kept.node] ? versionLinesOf(kept.node, own) : null;
              const table = lines?.table ?? own;
              const c = lines ? specOnLines(kept, lines) : kept;
              return table ? <Explorer table={table} spec={c} prices={results.prices} yearEndMonth={yearEndMonth} sourceNote={sourceNote} cpi={result?.results[CPI_NODE]} onChange={(s) => apply({ kind: "saveChart", chart: s })} /> : <p className="hint">The data for this chart is not available.</p>;
            }}
            editable={show.chartEdits}
            drawView={(v, controls) => <SavedViewPanel view={v} ctx={ctx} known={model.datasets.versions?.rows.map((r) => String(r.Version))} go={(t) => open(t as Tab)} controls={controls} />}
          />
        )}
        {tab === "airports" && <ReferenceAirportsPage results={results} pick={pick} bar={bar} benchmarks={raw.datasets.benchmarks} />}
        {tab === "window" && <WindowReportPage results={results} pick={pick} bar={bar} yearEndMonth={yearEndMonth ?? 6} />}
        {tab === "carried" && <MoneyCarriedPage results={results} pick={pick} bar={bar} />}
        {tab === "explainer" && <div className="carried-page"><section className="panel">{bar}</section><ExplainerView results={results} pick={pick} {...(readOnly ? {} : { onKeep: (o: Record<string, string | number | boolean>, title: string) => ctx.onSaveView?.({ ...savedViewOf("revenue", topic("revenue").steps.findIndex((s) => s.chart.kind === "view" && s.chart.name === "explainer") + 1, pick), id: `view:revenue:explainer:${Date.now()}`, title, options: o }) })} /></div>}
        {tab === "reference" && <ReferenceChecksPage results={results} pick={pick} bar={bar} reference={raw.datasets[REFERENCE_RESULTS]} />}
        {tab === "whatif" && <WhatIf model={model} raw={raw} pick={pick} bar={bar} results={results} runMixes={runMixes} draft={sandbox} setDraft={setSandbox}
          kept={state.kept}
          onKeep={readOnly || presenting ? undefined : (q) => {
            const err = applyAll([{ kind: "keepOption", option: KeptOptionSchema.parse({ name: q.name, base: pick.version, mix: q.mix }) }]);
            if (err) setError(err);
            else setNotice(`Kept "${q.name}" as an option: it is on the Options table and every chart, compared with ${pick.version}.`);
          }}
          onDropKept={readOnly || presenting ? undefined : (name) => { const err = applyAll([{ kind: "dropKept", name }]); if (err) setError(err); }} />}
        {/* The one place for capex what-ifs (UI-SANDBOX-006): each project's effect, moving or dropping capex, a new project. */}
        {tab === "whatif" && (
          <section className="panel whatif-capex">
            <h2>Capex what-ifs</h2>
            {WHATIF_CAPEX_TOOLS.map((t) => (
              <details key={t.short} className="settings-fold">
                <summary>{t.short}: {t.question}</summary>
                <StepChartView chart={t.chart} ctx={ctx} title={t.short} />
              </details>
            ))}
          </section>
        )}
        {tab === "periods" && (() => {
          // Each change is one undo step; an error is shown on the plan it came from.
          const tryEdits = (make: () => Edit[]): string | null => { try { return applyAll(make()); } catch (err) { return err instanceof Error ? err.message : String(err); } };
          const periodsNow = (p: string) => String(model.scenarios?.[p]?.pricing.pricingPeriods ?? model.settings.pricingPeriods ?? "");
          const basePricing = pricingList?.find((p) => p.status === "Base case") ?? pricingList?.[0];
          return (
            <PeriodPlansPage
              plans={plans}
              years={modelYears(model.settings)}
              editable={!readOnly && !presenting}
              hasPricings={!!pricingList?.length}
              onAdd={(from) => tryEdits(() => addPlanEdits(state, from?.periods ?? (basePricing ? periodsNow(basePricing.name) : String(model.settings.pricingPeriods ?? "")), from ? `${from.name} copy` : "New plan").edits)}
              onSet={(plan, text) => tryEdits(() => setPlanEdits(state, plan, text))}
              onRename={(plan, to) => tryEdits(() => renamePlanEdits(state, plan, to))}
              onDelete={(plan) => tryEdits(() => deletePlanEdits(state, plan, plans.find((x) => x.name === plan)?.usedBy ?? []))}
              onStart={pricingList ? () => tryEdits(() => startPlansEdits(state, pricingList, periodsNow)) : undefined}
              openPricings={() => open("versions")}
            />
          );
        })()}
        {tab === "versions" && (
          <VersionsPage
            raw={raw}
            pricings={pricingList}
            error={pricingsError}
            editable={!readOnly && !presenting}
            onShow={(p) => { setPick({ version: p, baseline: pick.baseline === p ? null : pick.baseline }); setNotice(`Showing ${p}.`); }}
            onSwap={(p, column, version) => optionChange(() => swapEdits(state, p, column, version), p)}
            onPlan={(p, plan) => optionChange(() => planEdits(state, p, plan), p)}
            plans={plans}
            openPlans={() => open("periods")}
            onNewOption={() => optionChange(() => newOptionEdits(state), null)}
            onPath={(p, target) => optionChange(() => pathEdits(state, p, target), p)}
            onShowAs={(p, show) => optionChange(() => showEdits(state, p, show), p)}
            onCompare={(p, other) => optionChange(() => compareEdits(state, p, other), p)}
            periodsOf={(p) => ({ text: String(model.scenarios?.[p]?.pricing.pricingPeriods ?? model.settings.pricingPeriods ?? ""), own: state.scenarios[p]?.pricing.pricingPeriods !== undefined })}
            waccOf={(p) => waccText(results["input:parameters"], p)}
            paramsOf={(p) => { const row = pricingList?.find((x) => x.name === p); return (row && inputVersionOf(row, "parameters")) ?? p; }}
            onWacc={(p, rate, fromFY) => {
              try {
                const row = pricingList?.find((x) => x.name === p);
                return applyAll(waccFromEdits(state, (row && inputVersionOf(row, "parameters")) ?? p, rate, fromFY, Number(model.settings.lastFY ?? fromFY), yearEndMonth ?? 6));
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            }}
            years={modelYears(model.settings)}
            setCheck={(p) => setChecks.get(p) ?? null}
            onRecord={(p) => { const err = applyAll([{ kind: "recordSet", record: recordSet(model, results.prices, p, new Date().toISOString().slice(0, 10)) }]); if (err) setError(err); }}
            onCopy={(p) => optionChange(() => copyEdits(state, p), p)}
            onRename={(p, name) => {
              try {
                const err = applyAll(renameEdits(state, p, name));
                if (!err && pick.version === p) setPick({ version: name.trim(), baseline: pick.baseline });
                return err;
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            }}
            chartNames={nameLines}
            onChartName={(name, chartName) => {
              try {
                return applyAll(chartNameEdits(state, raw, name, chartName));
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            }}
            onRenameInput={(dataset, version, name) => {
              try {
                return applyAll(renameInputVersionEdits(state, raw, dataset, version, name));
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            }}
            onMergeRepeats={repeats.length ? () => { const err = applyAll(repeats); if (err) setError(err); } : undefined}
            onMakeBase={(p) => {
              const today = new Date().toISOString().slice(0, 10);
              // The old base case becomes a set pricing: its prices and inputs are recorded for the reproduce check (CALC-SET-001).
              const was = pricingList?.find((x) => x.status === "Base case" && x.name !== p);
              const record: Edit[] = was ? [{ kind: "recordSet", record: recordSet(model, results.prices, was.name, today) }] : [];
              const err = applyAll([...makeBaseEdits(state, p, today), ...record]);
              if (err) setError(err);
            }}
            onReset={(p, ask) => {
              try {
                const { edits, show } = resetEdits(state, raw, p, ask, Number(model.settings.lastFY ?? ask.chargedTo), yearEndMonth ?? 6);
                const err = applyAll(edits);
                if (!err) { setPick({ version: show, baseline: p }); setNotice(`Made "${show}": charged to FY${ask.chargedTo} at ${p}'s prices, priced again from FY${ask.chargedTo + 1}. What moved the price is under the table.`); }
                return err;
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            }}
            trafficVersions={inputVersions(raw, "traffic")}
            onChargedTo={(p, fy) => optionChange(() => chargedToEdits(state, p, fy), p)}
            resetSummary={(p) => {
              const next = `FY${Number(p.chargedTo!.slice(2)) + 1}`;
              return (
                <PricingBridgeView
                  results={results}
                  pick={{ version: p.name, baseline: p.compareWith }}
                  runMixes={runMixes}
                  versioned={versioned}
                  options={{ measure: "Average price per passenger", fy: next, bridgeOrder: "traffic,parameters" }}
                  lastStepName={`Catch-up of the years charged (to ${p.chargedTo})`}
                  title={`What moved ${p.name}'s ${next} price per passenger from ${p.compareWith}'s`}
                  fixed
                  channel={`reset:${p.name}`}
                />
              );
            }}
            onStart={() => {
              try {
                const priced = model.datasets.versions ? distinctPriced(results) : [];
                return applyAll([{ kind: "addSource", dataset: "pricings", source: startPricingsSource(raw, priced) }]);
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            }}
          />
        )}
        {/* Prices actually charged (UI-PAST-003): past years fixed at what was charged, in every pricing. */}
        {tab === "versions" && model.datasets.charges && (
          <ChargedPrices
            source={state.sources[PAST_PRICES_SOURCE]}
            charges={model.datasets.charges.rows.map((r) => String(r.Charge))}
            firstFY={Number(model.settings.firstFY ?? 0)}
            lastFY={Number(model.settings.lastFY ?? 0)}
            yearEndMonth={yearEndMonth ?? 6}
            today={new Date().toISOString().slice(0, 10)}
            pricing={pick.version}
            modelPrices={results.prices}
            records={state.setRecords ?? []}
            editable={!readOnly && !presenting}
            onChange={(changes) => {
              try {
                return applyAll(chargedEdits(state.sources[PAST_PRICES_SOURCE], yearEndMonth ?? 6, changes));
              } catch (err) {
                return err instanceof Error ? err.message : String(err);
              }
            }}
            onUnversion={() => {
              const src = state.sources[PAST_PRICES_SOURCE];
              if (!src) return null;
              const { edits, dropped } = unversionEdits(src, yearEndMonth ?? 6);
              const err = applyAll(edits);
              if (!err && dropped) setNotice(`The past prices now hold in every pricing; ${dropped} ${dropped === 1 ? "row" : "rows"} for the same year and charge in another version ${dropped === 1 ? "was" : "were"} dropped.`);
              return err;
            }}
          />
        )}
        {tab === "settings" && !readOnly && <BrandingPanel key={state.name} branding={state.branding} modelName={state.name} apply={apply} onPresent={() => present(true)} />}
        {tab === "settings" && !readOnly && <SettingsTab state={state} apply={apply} />}
        {tab === "audit" && !readOnly && <AuditTab state={state} result={result} />}
      </ReasonsContext.Provider></DemandContext.Provider></PeriodsContext.Provider></ChartExportContext.Provider></main></div>
      {page && loaded && <PagesFoot page={page} ws={ws} />}
      {pages && show.statusBar && <FrameStatus text={loaded ? statusLine(busy) : ""} />}
      {!pages && loaded && <footer className="statusbar">
        {/* The base at the left and what it is compared with at the right (UI-NEXT-002, UI-NEXT-026). */}
        <ScenarioSwitch names={chartNames} list={versionList} base={pick.version} compared={tryOn ? TRIAL : vsLabel ?? pick.baseline} groups={tryOn ? footGroups.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, on: false })) })) : footGroups} madeOf={madeOfShown} openScenarios={() => open("versions")}
          compare={(i) => { setTrying(false); setVersus(i?.versus ? { model: state.name, over: pick.baseline, at: i.versus } : null); if (!i?.versus) versionList.compare(i?.label ?? null); }}>
          {show.statusBar && <>
          {readOnly && <span className="status read-only" title={`Signed with key id ${readOnly.keyId}`}>Read-only reviewer file from {readOnly.from}</span>}
          {statusLine(busy || (!!vsLabel && !vsDone)) && <span className="status busy" aria-live="polite">{statusLine(true)}</span>}
          </>}
        </ScenarioSwitch>
      </footer>}
      {dialog === "save" && <SaveDialog state={state} onClose={() => setDialog(null)} />}
      {dialog === "open" && <OpenDialog initialFile={openFile} onClose={() => { setDialog(null); setOpenFile(null); }} onLoad={(s, note) => { setDialog(null); setOpenFile(null); load(s, openingTab("open"), note); }} />}
      {dialog === "templates" && <TemplatesDialog onClose={() => setDialog(null)} />}
      {dialog === "excel" && <ExcelDialog results={engineResults ?? {}} pick={pick} model={state.name} engineVersion={ENGINE_VERSION} settled={settled} onClose={() => setDialog(null)} />}
      {dialog?.startsWith("share:") && (
        <ShareDialog audience={dialog.slice(6) as Audience} airport={state.name} results={engineResults ?? {}} versionsTable={model.datasets.versions} charts={shareableCharts(state.charts)} questions={state.questions ?? []} engineVersion={ENGINE_VERSION}
          makeModel={(versions, charts, name) => reviewerModel(state, model.datasets.versions, versions, charts, name)}
          signingKey={state.signingKey} onKey={(k) => setHistory((h) => withSigningKey(h, k))} demand={demand} onClose={() => setDialog(null)} />
      )}
      {dialog === "openShare" && (
        <OpenShareDialog onClose={() => setDialog(null)} onReviewer={(payload, keyId) => {
          try {
            const opened = AppState.parse(payload.model);
            setDialog(null);
            // The question log goes in only when the airport sent it with the file (UI-SHARE-006).
            load({ ...opened, log: [], signingKey: undefined, ...(payload.questions?.length ? { questions: payload.questions } : {}) }, openingTab("open"), `Read-only reviewer file from ${payload.airport} (${payload.versions.join(", ")}), signed with key id ${keyId.slice(0, 16)}…`);
            setReadOnly({ from: payload.airport, keyId });
          } catch {
            setError("This reviewer file's model could not be read.");
          }
        }} />
      )}
    </div>
  );
}

const GearIcon = () => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" role="img" aria-label="Model and settings"><circle cx="12" cy="12" r="3.2" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1" /></svg>;

/**
 * The landing page (UI-003, UI-LAND-001), a visual portal: a one-line introduction, then
 * three cards (Your model, opening the last saved model again (UI-LAST-001), and the two example airports with a
 * picture and three figures each), then tiles for templates, an empty model and the small test airport. Each choice is
 * the same action as its Data menu item.
 */
function Landing(props: { onAction: (a: FileAction) => void; onOpen: (f: File | null) => void; onAbout: () => void }) {
  const [last, setLast] = useState<RecentFiles | undefined>();
  const [checked, setChecked] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { void browserStore.get("aero").then((r) => { setLast(r); setChecked(true); }); }, []);
  const offer = landingOffer(last);
  async function openLast() {
    setErr(null);
    if (offer.kind !== "last" || !offer.reload) { props.onOpen(null); return; }
    try {
      props.onOpen((await reloadFiles(last!))[0] ?? null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }
  const tiles: { label: string; icon: keyof typeof ICONS; run: () => void }[] = [
    { label: "Download templates", icon: "download", run: () => props.onAction({ kind: "templates" }) },
    { label: "Start an empty model", icon: "plus", run: () => props.onAction({ kind: "new" }) },
    { label: "Open a share file", icon: "plane", run: () => props.onAction({ kind: "openShare" }) },
    { label: "About aeroprice", icon: "info", run: props.onAbout },
  ];
  return (
    <div className="landing">
      <LandingBackground />
      <header className="landing-hero">
        <div>
          <h1>Airport pricing, from assets to charges.</h1>
          <p className="landing-lede">Every step is a chart. Compare pricing options side by side.</p>
        </div>
      </header>

      <div className="portal-grid">
        <section className="portal-card portal-yours" aria-labelledby="landing-yours">
          <span className="portal-icon">{ICONS.folder}</span>
          <h2 id="landing-yours">Your model</h2>
          <p>{checked && offer.kind === "last" ? <strong>{offer.label}</strong> : "A saved .aero file and its password."}</p>
          {err && <div className="issue error">{err}</div>}
          <div className="portal-actions">
            {checked && offer.kind === "last" ? (
              <>
                <button className="big" onClick={() => void openLast()}>Open</button>
                <button className="link" onClick={() => props.onOpen(null)}>Another model…</button>
              </>
            ) : (
              <button className="big" onClick={() => props.onOpen(null)}>Open saved model…</button>
            )}
          </div>
        </section>

        {LANDING_EXAMPLES.map((e) => (
          <button key={e.id} className="portal-card portal-example" onClick={() => props.onAction({ kind: "demo", id: e.id })} aria-label={`Open ${e.name}, ${e.kind.toLowerCase()} example`}>
            <span className="portal-art">{e.id === "ridgeway" ? <AlpineArt /> : <HubArt />}</span>
            <span className="portal-body">
              <span className="example-kind">{e.kind}</span>
              <span className="portal-name">{e.name}</span>
              <span className="portal-stats">
                {e.stats.map((s) => <span key={s.label}><b>{s.value}</b>{s.label}</span>)}
              </span>
              <span className="portal-go">Explore <span aria-hidden="true">→</span></span>
            </span>
          </button>
        ))}
      </div>

      <div className="portal-tiles" aria-label="Start your own">
        {tiles.map((t) => (
          <button key={t.label} className="portal-tile" onClick={t.run}><span className="portal-icon small">{ICONS[t.icon]}</span>{t.label}</button>
        ))}
      </div>

      <p className="landing-privacy"><span className="portal-icon tiny">{ICONS.lock}</span>Runs in your browser. Nothing is uploaded; saved models are encrypted.</p>
    </div>
  );
}

/** Line icons for the landing page, drawn in the text colour. */
const ICON_PROPS = { width: 24, height: 24, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
const ICONS = {
  folder: <svg {...ICON_PROPS}><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M12 11v5M9.5 13.5 12 11l2.5 2.5" /></svg>,
  download: <svg {...ICON_PROPS}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19h14" /></svg>,
  plus: <svg {...ICON_PROPS}><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M12 8.5v7M8.5 12h7" /></svg>,
  plane: <svg {...ICON_PROPS}><path d="M10.5 20 12 15l6 1.5 1-1.5-6.5-4L13 5.5a1.5 1.5 0 0 0-3 0l.5 5.5L4 15l1 1.5L11 15" /></svg>,
  info: <svg {...ICON_PROPS}><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5M12 7.6v.1" /></svg>,
  chart: <svg {...ICON_PROPS}><path d="M4 19h16M7 16v-5M11 16V8M15 16v-3M19 16V6" /></svg>,
  layers: <svg {...ICON_PROPS}><path d="M12 4 3 9l9 5 9-5zM3 14l9 5 9-5" /></svg>,
  tag: <svg {...ICON_PROPS}><path d="M4 12V5a1 1 0 0 1 1-1h7l8 8-8 8z" /><circle cx="8.5" cy="8.5" r="1.3" /></svg>,
  compare: <svg {...ICON_PROPS}><path d="M8 4v16M16 4v16M4 8h8M12 16h8" /></svg>,
  repeat: <svg {...ICON_PROPS}><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3M18 3v4h-4M6 21v-4h4" /></svg>,
  lock: <svg {...ICON_PROPS}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>,
};

/**
 * The About page (UI-ABOUT-001): what aeroprice does as four picture steps, why it can be trusted as three tiles, and
 * the way back to the landing page or into an example. Few words, like the landing page.
 */
const ABOUT_STEP_ICONS: (keyof typeof ICONS)[] = ["layers", "chart", "tag", "compare"];
const ABOUT_PRINCIPLE_ICONS: (keyof typeof ICONS)[] = ["lock", "repeat", "compare"];

function About(props: { onAction: (a: FileAction) => void; onHome: () => void }) {
  return (
    <div className="landing about">
      <LandingBackground />
      <header className="landing-hero">
        <div>
          <h1>About aeroprice</h1>
          <p className="landing-lede">Aeronautical pricing for airports, using the building-block method.</p>
        </div>
      </header>
      <ol className="about-steps">
        {ABOUT_STEPS.map((s, i) => (
          <li key={s.title} className="portal-card">
            <span className="portal-icon small">{ICONS[ABOUT_STEP_ICONS[i]!]}</span>
            <span className="about-num">{i + 1}</span>
            <b>{s.title}</b>
            <span>{s.note}</span>
          </li>
        ))}
      </ol>
      <div className="about-principles">
        {ABOUT_PRINCIPLES.map((p, i) => (
          <div key={p.title}><span className="portal-icon small">{ICONS[ABOUT_PRINCIPLE_ICONS[i]!]}</span><b>{p.title}</b><span>{p.note}</span></div>
        ))}
      </div>
      <div className="about-actions">
        <button className="primary big" onClick={() => props.onAction({ kind: "demo", id: LANDING_EXAMPLES[0]!.id })}>Try {LANDING_EXAMPLES[0]!.name}</button>
        <button onClick={props.onHome}>Back to start</button>
      </div>
    </div>
  );
}

/** A light line drawing behind the landing page: flight paths arcing between airports over soft contour lines. Decorative. */
function LandingBackground() {
  const contours = [0, 1, 2, 3, 4, 5].map((i) => `M-40 ${640 + i * 34} C 260 ${560 + i * 30}, 520 ${700 + i * 26}, 820 ${600 + i * 30} S 1300 ${520 + i * 34}, 1640 ${620 + i * 30}`);
  const routes: [number, number, number, number, number][] = [
    [120, 520, 760, 300, -180], [760, 300, 1420, 420, -140], [220, 180, 760, 300, -90], [760, 300, 1180, 760, 160], [1180, 760, 1500, 160, -260],
  ];
  return (
    <svg className="landing-bg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <g fill="none" stroke="#0E6B6B" strokeWidth="1.2" opacity="0.10">{contours.map((d) => <path key={d} d={d} />)}</g>
      <g fill="none" stroke="#12243D" strokeWidth="1.4" strokeDasharray="2 7" strokeLinecap="round" opacity="0.16">
        {routes.map(([x1, y1, x2, y2, lift]) => <path key={`${x1}-${x2}`} d={`M${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 + lift} ${x2} ${y2}`} />)}
      </g>
      <g fill="#0E6B6B" opacity="0.18">
        {[[120, 520], [760, 300], [1420, 420], [220, 180], [1180, 760], [1500, 160]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="5" />)}
      </g>
    </svg>
  );
}

/** Ridgeway Alpine's card picture: mountains and a jet climbing out. Decorative. */
function AlpineArt() {
  return (
    <svg viewBox="0 0 320 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <rect width="320" height="120" fill="#CFE3E1" />
      <path d="M0 120 L70 38 L104 70 L150 20 L206 84 L238 54 L320 118 V120Z" fill="#0E6B6B" opacity="0.55" />
      <path d="M150 20 L166 38 L156 36 L146 44 L138 34Z M70 38 L82 52 L72 50 L62 56Z" fill="#FFFFFF" opacity="0.9" />
      <path d="M0 120 L48 82 L96 108 L150 70 L214 112 L270 88 L320 110 V120Z" fill="#12243D" />
      <g transform="translate(228 30) rotate(-14)" fill="#12243D"><path d="M0 4 L34 0 L40 3 L34 6 L0 6Z" /><path d="M17 4 L9 -9 L14 -9 L28 4Z" /><path d="M2 4 L-2 -3 L3 -3 L7 4Z" /></g>
    </svg>
  );
}

/** Port Calder's card picture: terminals, a control tower and a widebody on approach. Decorative. */
function HubArt() {
  return (
    <svg viewBox="0 0 320 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <rect width="320" height="120" fill="#F6F0E6" />
      <rect x="0" y="104" width="320" height="16" fill="#12243D" />
      <path d="M20 104 V84 Q70 66 120 84 V104Z M130 104 V78 Q190 58 250 78 V104Z M286 104 V90 Q300 84 314 90 V104Z" fill="#0E6B6B" />
      <rect x="270" y="44" width="8" height="60" fill="#12243D" />
      <path d="M262 34 H286 L282 46 H266Z" fill="#12243D" />
      <path d="M0 112 H320" stroke="#F6F0E6" strokeWidth="1.5" strokeDasharray="10 8" />
      <g transform="translate(60 28) rotate(8)" fill="#12243D"><path d="M0 5 L52 0 L60 4 L52 8 L0 8Z" /><path d="M24 5 L14 -11 L20 -11 L38 5Z M24 7 L14 23 L20 23 L38 7Z" /><path d="M2 5 L-3 -4 L3 -4 L8 5Z" /></g>
    </svg>
  );
}

function OpenDialog(props: { initialFile?: File | null; onClose: () => void; onLoad: (s: AppState, notice?: string) => void }) {
  const [file, setFile] = useState<File | null>(props.initialFile ?? null);
  const [password, setPassword] = useState("");
  const [plain, setPlain] = useState(false);
  const [opening, setOpening] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [recent, setRecent] = useState<RecentFiles | undefined>();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { void browserStore.get("aero").then(setRecent); }, []);
  useEffect(() => {
    let live = true;
    setPlain(false);
    void file?.text().then((t) => { if (live) setPlain(isPlainAero(t)); }, () => {});
    return () => { live = false; };
  }, [file]);
  async function choose() {
    setErr(null);
    const files = await pickWithHandles("aero", { "application/octet-stream": [".aero"] }, false);
    if (files === undefined) { input.current?.click(); return; }
    if (files[0]) { setFile(files[0]); setRecent(await browserStore.get("aero")); }
  }
  async function fromInput(f: File | undefined) {
    setFile(f ?? null);
    if (!f) return;
    const r = recentRecord([f.name]);
    await browserStore.set("aero", r);
    setRecent(r);
  }
  async function useLast() {
    setErr(null);
    try {
      setFile((await reloadFiles(recent!))[0] ?? null);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }
  async function open() {
    if (!file) return;
    setOpening(true);
    try {
      const { state, added } = await openAppState(await file.text(), password, new Date().toISOString());
      const note = added.length
        ? `This file was saved by an older version, so these settings were added with their defaults (see the Settings tab and the Audit log): ${added.map((a) => `${a.key} = ${String(a.value)}`).join(", ")}`
        : undefined;
      props.onLoad(state, note);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setOpening(false);
    }
  }
  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Open a saved model</h2>
        <div className="row">
          <button onClick={() => void choose()}>Choose .aero file</button>
          <span className="hint">{file ? file.name : "No file chosen"}</span>
        </div>
        <input ref={input} type="file" accept=".aero" hidden onChange={(e) => void fromInput(e.target.files?.[0])} />
        {recent && !file && (
          <p className="hint recent-file">
            Last opened: {recentLabel(recent)}
            {canReload(recent) && <> <button className="link" onClick={() => void useLast()}>Use it again</button></>}
          </p>
        )}
        {!plain && <input type="password" autoFocus placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        {err && <div className="issue error">{err}</div>}
        <div className="row">
          <button className="primary" disabled={!file || !(plain || password) || opening} onClick={() => void open()}>{opening ? "Opening…" : "Open"}</button>
          <button onClick={props.onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function TemplatesDialog(props: { onClose: () => void }) {
  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Templates</h2>
        <ul className="templates">
          <li><a href={templateXlsxUrl} download="southlake-templates.xlsx">All templates (xlsx, one sheet per dataset)</a></li>
          {Object.entries(southlakeCsvUrls).sort().map(([path, url]) => {
            const name = path.split("/").pop()!;
            return <li key={name}><a href={url} download={name}>{name}</a></li>;
          })}
        </ul>
        <div className="row"><button onClick={props.onClose}>Close</button></div>
      </div>
    </div>
  );
}

function SettingsTab(props: { state: AppState; apply: (e: Edit) => void }) {
  const s = props.state.settings;
  const num = (key: string, label: string, min: number, max: number) => (
    <label key={key} id={settingFieldId(key)}>
      {label}
      <input type="number" min={min} max={max} value={Number(s[key] ?? "")} onChange={(e) => e.target.value && props.apply({ kind: "setSetting", key, value: Number(e.target.value) })} />
    </label>
  );
  const pick = (key: string, label: string, options: [string, string][]) => (
    <label key={key} id={settingFieldId(key)}>
      {label}
      <select value={String(s[key] ?? "")} onChange={(e) => props.apply({ kind: "setSetting", key, value: e.target.value })}>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );
  // Earlier treatments (CALC-SPLIT-001): what was done before, e.g. "mid-year to FY2032", so a model can show the change.
  const earlier = (key: string, example: string) => (
    <label key={`${key}Earlier`} id={settingFieldId(`${key}Earlier`)} className="earlier" title="Leave blank when every year uses the setting above. Earliest first; separate several with ;">
      Earlier, if different (e.g. {example})
      <input type="text" defaultValue={String(s[`${key}Earlier`] ?? "")} onBlur={(e) => props.apply({ kind: "setSetting", key: `${key}Earlier`, value: e.target.value.trim() })} />
    </label>
  );
  const text = (key: string, label: string, title: string) => (
    <label key={key} id={settingFieldId(key)} title={title}>
      {label}
      <input type="text" defaultValue={String(s[key] ?? "")} onBlur={(e) => props.apply({ kind: "setSetting", key, value: e.target.value.trim() })} />
    </label>
  );
  const usesDays = s.cashFlowTiming === "days" || String(s.cashFlowTimingEarlier ?? "").includes("days");
  // Advanced and NZ regulation folds remember being open in this browser (UI-SET-002).
  const store = typeof window !== "undefined" ? window.localStorage : undefined;
  const [folds, setFolds] = useState<SettingsFold[]>(() => readFolds(store));
  const fold = (id: SettingsFold, title: string, body: React.ReactNode) => (
    <details className="settings-fold" open={folds.includes(id)} onToggle={(e) => {
      const open = (e.currentTarget as HTMLDetailsElement).open;
      const next = open ? [...folds, id] : folds.filter((f) => f !== id);
      if (open !== folds.includes(id)) { setFolds(next); writeFolds(store, next); }
    }}>
      <summary>{title}</summary>
      {body}
    </details>
  );
  return (
    <section className="panel settings">
      <h2>Settings</h2>
      {/* The basics (UI-SET-001). */}
      {num("yearEndMonth", "Financial year ends in month (1 to 12)", 1, 12)}
      {num("firstFY", "First financial year", 1990, 2100)}
      {num("lastFY", "Last financial year", 1990, 2100)}
      <label id={settingFieldId("pricingPeriods")}>
        Pricing periods (e.g. PSE4: FY2028-FY2032; PSE5: FY2033-FY2037)
        <input type="text" defaultValue={String(s.pricingPeriods ?? "")} onBlur={(e) => props.apply({ kind: "setSetting", key: "pricingPeriods", value: e.target.value })} />
      </label>
      {pick("priceEscalation", "Prices move each year by", [["CPI", "CPI"], ["Flat", "Flat (no change)"]])}
      {/* Escalators (CALC-ESC-003, CALC-ESC-004, CALC-EXT-001): Flat, 2%, CPI, Passengers, "Passengers: International", an escalators-file name, or parts joined by " x ". */}
      {text("opexEscalator", "Opex pools without their own method grow with (blank: Passengers x CPI)", "An escalator: Flat, 2%, CPI, Passengers, Movements, \"Passengers: International\", a name from the escalators file, or parts joined by x")}
      {text("extendTraffic", "Traffic past its last year grows with (blank: held flat; None: not extended; e.g. 2% or CPI)", "Extends each priced version's traffic to the last financial year; cannot be a traffic measure")}
      {text("extendOtherRevenue", "Other revenue past its last year grows with (blank: Passengers x CPI; None: not extended)", "Extends each priced version's other revenue to the last financial year")}
      {text("revaluationEscalator", "Revaluation, where no Revaluation rate is given, follows (blank: CPI)", "An escalator such as 3% or a construction cost index from the escalators file; not a traffic measure")}
      {/* Switches that only exist to match an older model (UI-SET-002). */}
      {fold("advanced", "Advanced: to match an older model", <>
        {pick("cashFlowTiming", "Cash flows arrive", [["mid-year", "Mid-year"], ["end-year", "End of year"], ["days", "Days before year end (disclosure template)"]])}
        {earlier("cashFlowTiming", "mid-year to FY2032")}
        {usesDays && num("revenueDaysBeforeYearEnd", "Revenue arrives this many days before year end", 0, 364)}
        {usesDays && earlier("revenueDaysBeforeYearEnd", "120 to FY2032")}
        {usesDays && num("expenditureDaysBeforeYearEnd", "Expenditure is paid this many days before year end", 0, 364)}
        {usesDays && earlier("expenditureDaysBeforeYearEnd", "182 to FY2032")}
        {pick("firstYearDepreciation", "Capex starts depreciating", [["next-year", "The year after commissioning"], ["half-year", "Half a year in the commissioning year"], ["full-year", "A full year in the commissioning year"]])}
        {earlier("firstYearDepreciation", "full-year to FY2027")}
        {pick("assetGrowthBasis", "Asset growth charges follow", [["opening", "Opening gross asset value"], ["closing", "Closing gross asset value"]])}
        {earlier("assetGrowthBasis", "closing to FY2026")}
        <label id={settingFieldId("fractionalVolumesTo")} title="For replicating an earlier model's past figures. Forecast volumes should stay whole.">
          Part passengers, movements or MCTOW allowed up to (e.g. FY2026, or All years; blank: none)
          <input type="text" defaultValue={String(s.fractionalVolumesTo ?? "")} onBlur={(e) => props.apply({ kind: "setSetting", key: "fractionalVolumesTo", value: e.target.value.trim() })} />
        </label>
      </>)}
      {/* New Zealand items (UI-SET-003); the ComCom check itself stays under Results. */}
      {fold("nz", "NZ regulation", <>
        <label id={settingFieldId(NZ_REGULATION)}>
          NZ regulation items
          <select value={nzRegulationOn(s) ? "on" : "off"} onChange={(e) => props.apply({ kind: "setSetting", key: NZ_REGULATION, value: e.target.value === "on" ? "" : "off" })}>
            <option value="on">Shown (New Zealand airport)</option>
            <option value="off">Hidden</option>
          </select>
        </label>
      </>)}
      {/* Wash-ups are rows of the washups input file (CALC-WASHUPS-007, UI-WASHUP-005): no settings here. */}
    </section>
  );
}

function AuditTab(props: { state: AppState; result: ReturnType<typeof useEngine>["result"] }) {
  const { state, result } = props;
  return (
    <div className="audit">
      <section className="panel">
        <h2>Last calculation</h2>
        {result && (
          <ul>
            <li>Took {result.ms.toFixed(1)} ms</li>
            <li>Recalculated: {result.report.ran.map(nodeTitle).join(", ") || "nothing"}</li>
            <li>Reused unchanged: {result.report.reused.map(nodeTitle).join(", ") || "nothing"}</li>
            {Object.entries(result.report.errors).map(([n, m]) => <li key={n} className="issue error">{nodeTitle(n)}: {m}</li>)}
          </ul>
        )}
        {result && Object.keys(result.report.timings ?? {}).length > 0 && (
          <>
            <h3>Slowest steps</h3>
            {/* UI-AUDIT-001 */}
            <table className="numbers">
              <thead><tr><th>Step</th><th>ms</th><th>Rows</th></tr></thead>
              <tbody>
                {slowestSteps(result.report.timings, result.results).map((t) => (
                  <tr key={t.node}><td>{nodeTitle(t.node)}</td><td>{t.ms.toFixed(0)}</td><td>{t.rows === null ? "" : t.rows.toLocaleString("en-NZ")}</td></tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </section>
      <section className="panel">
        <h2>Edit log ({state.log.length})</h2>
        <table className="numbers">
          <thead><tr><th>Time</th><th>Change</th></tr></thead>
          <tbody>
            {[...state.log].reverse().map((l, i) => (
              <tr key={i}><td>{l.at.replace("T", " ").slice(0, 19)}</td><td data-exact="">{describe(l.edit)}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function describe(e: Edit): string {
  switch (e.kind) {
    case "addSource": return `Added dataset ${e.dataset} from ${e.source.fileName}`;
    case "removeSource": return `Removed dataset ${e.dataset}`;
    case "setMarking": return `Changed columns or hierarchies of ${e.dataset}`;
    case "setCell": return `${e.dataset}: row ${e.row + 1}, column ${e.col + 1} set to "${e.value}"`;
    case "addRow": return `${e.dataset}: added a row`;
    case "addRows": return `${e.dataset}: added ${e.rows.length} row${e.rows.length === 1 ? "" : "s"}`;
    case "deleteRow": return `${e.dataset}: deleted row ${e.row + 1}`;
    case "setSetting": return `Setting ${e.key} = ${String(e.value)}`;
    case "setScenario": return `Set pricing scenario for ${e.version}`;
    case "keepOption": return `Kept the what-if "${e.option.name}" as an option`;
    case "dropKept": return `Removed the kept option "${e.name}"`;
    case "recordSet": return `Recorded the set prices of "${e.record.pricing}"`;
    case "setControl": return e.value.trim() ? `Control total source figure ${e.value.trim()}` : "Cleared a control total source figure";
    case "saveChart": return `Saved chart "${e.chart.title}"`;
    case "removeChart": return `Removed a chart`;
    case "setReason": return e.text.trim() ? `Gave a reason for ${e.key}` : `Took away the reason for ${e.key}`;
    case "setIsolate": return e.isolate ? "Changed what Revenue and Prices isolate" : "Cleared Isolate";
    case "setBranding": return e.branding ? "Changed the presentation look" : "Went back to the house style";
    case "setTimeline": return e.steps.length ? `Set the consultation timeline (${e.steps.length} step${e.steps.length === 1 ? "" : "s"})` : "Cleared the consultation timeline";
    case "askQuestion": return `Asked a question on ${e.question.chartTitle}`;
    case "answerQuestion": return e.answer.trim() ? "Answered a question" : "Cleared an answer";
    case "removeQuestion": return "Removed a question";
    case "moveChart": return `Moved a Key chart to place ${e.to + 1}`;
    case "keepChart": return e.spec ? `Kept the changes to "${e.spec.title}"` : "Put a chart back to its defaults";
    case "addCustomChart": return `Added "${e.chart.title}" to Custom charts`;
    case "removeCustomChart": return "Took a chart off Custom charts";
    case "setMainCharts": return e.ids ? `Pinned ${e.ids.length} main chart${e.ids.length === 1 ? "" : "s"}` : "Went back to the page's own main charts";
    case "editKeyChart": return `Changed a Key chart's ${[e.title !== undefined && "name", e.note !== undefined && "note", e.layout !== undefined && "slide layout"].filter(Boolean).join(" and ")}`;
  }
}

function SaveDialog(props: { state: AppState; onClose: () => void }) {
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    try {
      const text = open ? savePlainAero(props.state, ENGINE_VERSION) : await saveAero(props.state, p1, ENGINE_VERSION);
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = `${props.state.name.replace(/[^\w -]+/g, "").trim() || "model"}${open ? " (no password)" : ""}.aero`;
      a.click();
      URL.revokeObjectURL(url);
      props.onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-back" onClick={props.onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2>Save as .aero</h2>
        <p className="hint">{open ? "Anyone who has this file can read it." : "A lost password cannot be recovered."}</p>
        {!open && <>
          <input type="password" placeholder="Password (8 or more characters)" value={p1} onChange={(e) => setP1(e.target.value)} />
          <input type="password" placeholder="Repeat password" value={p2} onChange={(e) => setP2(e.target.value)} />
        </>}
        <label><input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} /> Save without a password</label>
        {err && <div className="issue error">{err}</div>}
        <div className="row">
          <button className="primary" disabled={busy || (!open && (p1.length < 8 || p1 !== p2))} onClick={() => void save()}>{busy ? "Saving…" : "Save"}</button>
          <button onClick={props.onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

/** The versions priced in a run (those with prices), for starting a pricings file (UI-PRICING-004). */
function distinctPriced(results: Record<string, Table>): string[] {
  const t = results.prices;
  return t ? [...new Set(t.rows.map((r) => String(r.Version)))] : [];
}
