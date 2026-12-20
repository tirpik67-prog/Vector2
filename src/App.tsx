import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode, type RefObject } from "react";
import {
  Activity,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronRight,
  Cpu,
  Disc3,
  FileUp,
  Gamepad2,
  Info,
  LayoutGrid,
  Monitor,
  Play,
  Plus,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Terminal,
  X,
  Zap,
} from "lucide-react";
import { MipsCore, FRAMEBUFFER, GPR_NAMES, RAM_BYTES, SCRATCHPAD_BYTES, disassembleMips } from "./engine/core";
import { CURRENT_VERSION, RELEASES } from "./data/releases";
import { SAMPLE_GAMES, type SampleGame } from "./data/games";
import "./styles.css";

type Page = "library" | "core" | "releases";
type StoredGame = DesktopGame;
type DisplayGame = SampleGame & {
  sample: boolean;
  extension: string;
  missing?: boolean;
};

type Toast = { message: string; tone: "info" | "success" | "error" };

const STORAGE_KEY = "vector2.library.v1";
const SAMPLE_KEY = "vector2.showSamples";
const ART_PALETTES = ["blue", "coral", "mint", "gold"];
const FILE_TYPES = ["iso", "bin", "chd", "cso", "elf", "gz", "img", "mdf", "zso"];

function readSavedGames(): StoredGame[] {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const games = stored ? JSON.parse(stored) : [];
    return Array.isArray(games) ? games.filter((game) => game && game.id && game.name) : [];
  } catch {
    return [];
  }
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

function shortName(name: string): string {
  return name.replace(/\.[^.]+$/, "");
}

function formatHex(value: number): string {
  return `0x${(value >>> 0).toString(16).padStart(8, "0")}`;
}

function App() {
  const [page, setPage] = useState<Page>("library");
  const [library, setLibrary] = useState<StoredGame[]>([]);
  const [libraryReady, setLibraryReady] = useState(false);
  const [showSamples, setShowSamples] = useState(() => {
    try {
      return window.localStorage.getItem(SAMPLE_KEY) !== "false";
    } catch {
      return true;
    }
  });
  const [playerName, setPlayerName] = useState("");
  const [search, setSearch] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedGame, setSelectedGame] = useState<DisplayGame | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);
  const [busy, setBusy] = useState(false);
  const [coreLoaded, setCoreLoaded] = useState(false);
  const [coreName, setCoreName] = useState("No program loaded");
  const [coreMessage, setCoreMessage] = useState("Run the built-in diagnostic or load a small ELF32 MIPS homebrew file.");
  const [cycles, setCycles] = useState(0);
  const [pc, setPc] = useState(0);
  const [registerValues, setRegisterValues] = useState<number[]>(() => Array(32).fill(0));
  const [instructionText, setInstructionText] = useState("—");
  const [breakpoints, setBreakpoints] = useState<number[]>([]);
  const desktop = typeof window !== "undefined" && !!window.desktop;

  const gameInputRef = useRef<HTMLInputElement>(null);
  const elfInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const machineRef = useRef<MipsCore | null>(null);
  const animationRef = useRef<number | null>(null);
  const browserFilesRef = useRef<Map<string, File>>(new Map());

  const notify = useCallback((message: string, tone: Toast["tone"] = "info") => {
    setToast({ message, tone });
  }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (window.desktop) {
        try {
          const [games, player] = await Promise.all([window.desktop.library(), window.desktop.player()]);
          if (!active) return;
          setLibrary(games);
          setPlayerName(player);
        } catch (error) {
          if (active) notify(error instanceof Error ? error.message : "Could not open the desktop library.", "error");
        }
      } else {
        setLibrary(readSavedGames());
      }
      if (active) setLibraryReady(true);
    };
    void load();
    return () => { active = false; };
  }, [notify]);

  useEffect(() => {
    if (!libraryReady || desktop) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(library));
    } catch {
      notify("This browser could not save the library. Try removing a few entries.", "error");
    }
  }, [desktop, library, libraryReady, notify]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAMPLE_KEY, String(showSamples));
    } catch {
      // The setting is still usable for this session when storage is disabled.
    }
  }, [showSamples]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => () => {
    if (animationRef.current !== null) window.cancelAnimationFrame(animationRef.current);
  }, []);

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (page === "library" && (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [page]);

  const games = useMemo<DisplayGame[]>(() => {
    const samples = showSamples ? SAMPLE_GAMES.map((game) => ({ ...game, sample: true, extension: "" })) : [];
    const imported = library.map((game, index) => {
      const extension = game.extension.toLowerCase();
      return {
        id: game.id,
        title: shortName(game.name),
        studio: "Your library",
        year: "Imported",
        genre: extension === "elf" ? "ELF homebrew" : "PS2 disc image",
        palette: ART_PALETTES[index % ART_PALETTES.length],
        mark: extension === "elf" ? "ELF" : "PS2",
        tag: extension.toUpperCase(),
        sample: false,
        extension,
        missing: game.missing,
      };
    });
    return [...samples, ...imported];
  }, [library, showSamples]);

  const filteredGames = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return games;
    return games.filter((game) => `${game.title} ${game.studio} ${game.genre} ${game.tag ?? ""}`.toLowerCase().includes(query));
  }, [games, search]);

  const cancelCoreRun = useCallback(() => {
    if (animationRef.current !== null) window.cancelAnimationFrame(animationRef.current);
    animationRef.current = null;
  }, []);

  const paintFrame = useCallback((machine: MipsCore) => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const image = new ImageData(FRAMEBUFFER.width, FRAMEBUFFER.height);
    image.data.set(machine.framebuffer());
    context.putImageData(image, 0, 0);
  }, []);

  const refreshDebugger = useCallback((machine: MipsCore) => {
    setRegisterValues(Array.from(machine.registers));
    setBreakpoints(Array.from(machine.breakpoints).sort((left, right) => left - right));
    try {
      const word = machine.instructionAt();
      setInstructionText(`${formatHex(word)}  ${disassembleMips(word)}`);
    } catch (error) {
      setInstructionText(error instanceof Error ? error.message : "unmapped instruction");
    }
  }, []);

  const runMachine = useCallback((machine: MipsCore) => {
    const previous = machineRef.current;
    if (previous && previous !== machine && !previous.halted) previous.stop("Replaced by another program");
    cancelCoreRun();
    machineRef.current = machine;
    setCoreLoaded(true);
    setCoreName(machine.sourceName);
    setCoreMessage("Running on the lightweight MIPS core. Unsupported instructions and out-of-range memory accesses stop execution with a reason.");
    setCycles(machine.cycles);
    setPc(machine.pc);
    refreshDebugger(machine);
    setBusy(true);
    const tick = () => {
      const result = machine.runSlice(8192);
      setCycles(result.cycles);
      setPc(result.pc);
      refreshDebugger(machine);
      paintFrame(machine);
      if (result.halted) {
        setBusy(false);
        setCoreMessage(result.reason === "BREAK instruction"
          ? `${machine.sourceName} halted cleanly at BREAK.`
          : result.reason.startsWith("Breakpoint at ")
            ? `${machine.sourceName} paused at ${result.reason.slice("Breakpoint at ".length)}.`
            : `${machine.sourceName} stopped: ${result.reason}`);
        animationRef.current = null;
        return;
      }
      animationRef.current = window.requestAnimationFrame(tick);
    };
    animationRef.current = window.requestAnimationFrame(tick);
  }, [cancelCoreRun, paintFrame, refreshDebugger]);

  const stopCore = useCallback(() => {
    cancelCoreRun();
    const machine = machineRef.current;
    if (machine && !machine.halted) machine.stop();
    setBusy(false);
    if (machine) {
      setCycles(machine.cycles);
      setPc(machine.pc);
      refreshDebugger(machine);
      setCoreMessage("Core paused by user. Continue or step from the current PC.");
    }
  }, [cancelCoreRun, refreshDebugger]);

  useEffect(() => {
    if (page !== "core" && busy) stopCore();
  }, [busy, page, stopCore]);

  const loadProgram = useCallback((bytes: Uint8Array, name: string, autoRun = false) => {
    try {
      const machine = new MipsCore();
      const image = machine.loadElf(bytes, name);
      const previous = machineRef.current;
      if (previous && previous !== machine && !previous.halted) previous.stop("Replaced by another program");
      cancelCoreRun();
      setBusy(false);
      machineRef.current = machine;
      setCoreLoaded(true);
      setCoreName(name);
      setCycles(0);
      setPc(image.entry);
      refreshDebugger(machine);
      setCoreMessage(`ELF loaded: ${image.segments.length} loadable segment${image.segments.length === 1 ? "" : "s"}. Run, step, or set a breakpoint.`);
      setPage("core");
      requestAnimationFrame(() => paintFrame(machine));
      notify(`${name} loaded into core RAM and scratchpad memory.`, "success");
      if (autoRun) runMachine(machine);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not load this ELF file.", "error");
    }
  }, [cancelCoreRun, notify, paintFrame, refreshDebugger, runMachine]);

  const refreshDesktopLibrary = useCallback(async () => {
    if (!window.desktop) return;
    const games = await window.desktop.library();
    setLibrary(games);
  }, []);

  const importGames = useCallback(async () => {
    if (window.desktop) {
      try {
        const added = await window.desktop.add();
        await refreshDesktopLibrary();
        if (added.length) notify(`${added.length} item${added.length === 1 ? "" : "s"} added to your library.`, "success");
      } catch (error) {
        notify(error instanceof Error ? error.message : "Could not add those files.", "error");
      }
    } else {
      gameInputRef.current?.click();
    }
  }, [notify, refreshDesktopLibrary]);

  const onGameFiles = useCallback((event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    if (!selected.length) return;
    const additions: StoredGame[] = [];
    for (const file of selected) {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!FILE_TYPES.includes(extension)) continue;
      const id = `browser-${crypto.randomUUID()}`;
      additions.push({ id, name: file.name, extension, missing: false });
      if (extension === "elf" && file.size <= 32 * 1024 * 1024) browserFilesRef.current.set(id, file);
    }
    if (additions.length) {
      setLibrary((current) => [...current, ...additions]);
      notify(`${additions.length} item${additions.length === 1 ? "" : "s"} added. Browser library stores names only; disc images open in PCSX2 on desktop.`, "success");
    } else {
      notify("No supported PS2 files were selected.", "error");
    }
    event.target.value = "";
  }, [notify]);

  const onElfFile = useCallback(async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) {
      notify("ELF files must be 32 MiB or smaller for this preview core.", "error");
      return;
    }
    try {
      loadProgram(new Uint8Array(await file.arrayBuffer()), file.name);
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not read the selected ELF.", "error");
    }
  }, [loadProgram, notify]);

  const choosePlayer = useCallback(async () => {
    if (!window.desktop) {
      notify("Configure PCSX2 in the desktop app to launch disc images.");
      return;
    }
    try {
      const name = await window.desktop.player(true);
      setPlayerName(name);
      if (name) notify(`PCSX2 connected: ${name}`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not configure PCSX2.", "error");
    }
  }, [notify]);

  const playGame = useCallback(async (game: DisplayGame) => {
    if (game.sample) {
      setSelectedGame(game);
      return;
    }
    if (game.missing) {
      notify("That file is no longer available. Re-import it from its current location.", "error");
      return;
    }
    if (game.extension === "elf") {
      try {
        let bytes: Uint8Array;
        if (window.desktop) {
          bytes = new Uint8Array(await window.desktop.elf(game.id));
        } else {
          const file = browserFilesRef.current.get(game.id);
          if (!file) {
            notify("Browser ELF access is session-only. Select the ELF again in Core Lab.", "error");
            setPage("core");
            return;
          }
          bytes = new Uint8Array(await file.arrayBuffer());
        }
        loadProgram(bytes, `${game.title}.elf`);
      } catch (error) {
        notify(error instanceof Error ? error.message : "Could not load this ELF file.", "error");
      }
      return;
    }
    if (!window.desktop) {
      notify("Disc images need the desktop app and a configured PCSX2 install.");
      return;
    }
    if (!playerName) {
      setSettingsOpen(true);
      notify("Choose your PCSX2 executable before launching a game.");
      return;
    }
    try {
      await window.desktop.launch(game.id);
      notify(`Sent ${game.title} to PCSX2.`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "PCSX2 could not start this game.", "error");
    }
  }, [loadProgram, notify, playerName]);

  const runDiagnostic = useCallback(() => {
    const machine = new MipsCore();
    machine.loadDiagnostic();
    setPage("core");
    runMachine(machine);
  }, [runMachine]);

  const runLoadedProgram = useCallback(() => {
    const machine = machineRef.current;
    if (!machine) {
      notify("Load an ELF file first.");
      return;
    }
    if (machine.halted) {
      if (machine.haltReason === "BREAK instruction") machine.resetCpu();
      else if (!machine.resume()) {
        notify(`Core stopped: ${machine.haltReason}. Reset or load a program to restart.`, "error");
        return;
      }
    }
    runMachine(machine);
  }, [notify, runMachine]);

  const stepCore = useCallback(() => {
    const machine = machineRef.current;
    if (!machine) {
      notify("Load an ELF file before stepping.");
      return;
    }
    let executedInstruction = "unknown instruction";
    try {
      const word = machine.instructionAt();
      executedInstruction = `${formatHex(word)} ${disassembleMips(word)}`;
    } catch (error) {
      notify(error instanceof Error ? error.message : "Cannot read the current instruction.", "error");
      return;
    }
    const result = machine.stepInstruction();
    setBusy(false);
    setCycles(result.cycles);
    setPc(result.pc);
    refreshDebugger(machine);
    paintFrame(machine);
    setCoreMessage(result.halted
      ? `${machine.sourceName} stopped: ${result.reason}`
      : `Stepped ${executedInstruction}.`);
  }, [notify, paintFrame, refreshDebugger]);

  const toggleBreakpoint = useCallback(() => {
    const machine = machineRef.current;
    if (!machine) {
      notify("Load a program before setting a breakpoint.");
      return;
    }
    if (busy) {
      notify("Pause execution before changing breakpoints.");
      return;
    }
    const address = machine.pc;
    if (machine.breakpoints.has(address)) {
      machine.removeBreakpoint(address);
      setCoreMessage(`Breakpoint removed at ${formatHex(address)}.`);
    } else {
      try {
        machine.addBreakpoint(address);
        setCoreMessage(`Breakpoint set at ${formatHex(address)}.`);
      } catch (error) {
        notify(error instanceof Error ? error.message : "Could not set a breakpoint.", "error");
        return;
      }
    }
    refreshDebugger(machine);
  }, [busy, notify, refreshDebugger]);

  const resetCore = useCallback(() => {
    cancelCoreRun();
    const machine = machineRef.current;
    if (!machine) return;
    machine.resetCpu();
    setBusy(false);
    setCoreLoaded(true);
    setCoreName(machine.sourceName);
    setCoreMessage(`${machine.sourceName} reset and ready.`);
    setCycles(0);
    setPc(machine.pc);
    refreshDebugger(machine);
    paintFrame(machine);
  }, [cancelCoreRun, paintFrame, refreshDebugger]);

  const changePage = (nextPage: Page) => {
    setPage(nextPage);
    setSelectedGame(null);
    if (nextPage !== "library") setSearch("");
  };

  const pageLabel = page === "library" ? "Library" : page === "core" ? "Core Lab" : "Releases";
  const isBrowser = !desktop;
  const importedCount = library.length;

  return (
    <div className="app-shell">
      <input
        ref={gameInputRef}
        className="visually-hidden"
        type="file"
        multiple
        accept=".iso,.bin,.chd,.cso,.elf,.gz,.img,.mdf,.zso"
        onChange={onGameFiles}
      />
      <input
        ref={elfInputRef}
        className="visually-hidden"
        type="file"
        accept=".elf"
        onChange={onElfFile}
      />

      <aside className="sidebar">
        <button className="brand-lockup" onClick={() => changePage("library")} aria-label="Vector2 home">
          <span className="brand-mark"><span>V</span><i /></span>
          <span className="brand-word">VECTOR<span>2</span><small>PLAYSTATION 2 LIBRARY</small></span>
        </button>

        <div className="sidebar-section-label">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Primary navigation">
          <button className={`nav-item ${page === "library" ? "active" : ""}`} onClick={() => changePage("library")}>
            <LayoutGrid size={18} strokeWidth={1.8} /> <span>Library</span><span className="nav-count">{importedCount || "—"}</span>
          </button>
          <button className={`nav-item ${page === "core" ? "active" : ""}`} onClick={() => changePage("core")}>
            <Cpu size={18} strokeWidth={1.8} /> <span>Core Lab</span><span className="nav-dot" />
          </button>
          <button className={`nav-item ${page === "releases" ? "active" : ""}`} onClick={() => changePage("releases")}>
            <Sparkles size={18} strokeWidth={1.8} /> <span>Releases</span><span className="nav-new">NEW</span>
          </button>
        </nav>

        <div className="sidebar-divider" />
        <div className="sidebar-section-label">YOUR SETUP</div>
        <button className="setup-card" onClick={() => setSettingsOpen(true)}>
          <span className={`setup-status ${playerName ? "connected" : ""}`}><Monitor size={16} /></span>
          <span className="setup-copy"><strong>{playerName || "PCSX2 not connected"}</strong><small>{playerName ? "READY TO LAUNCH" : "SET UP DESKTOP PLAYBACK"}</small></span>
          <ChevronRight size={15} className="setup-arrow" />
        </button>

        <div className="sidebar-spacer" />
        <button className="sidebar-core-card" onClick={() => changePage("core")}>
          <div className="sidebar-core-icon"><Activity size={16} /></div>
          <div><span>VECTOR CORE</span><strong>Experimental runtime</strong></div>
          <ArrowUpRight size={15} />
        </button>
        <div className="sidebar-footer">
          <span className="version-dot" /> <span>Preview <b>v{CURRENT_VERSION}</b></span>
          <button aria-label="Open settings" onClick={() => setSettingsOpen(true)}><Settings2 size={17} /></button>
        </div>
      </aside>

      <main className="main-shell">
        <header className="topbar">
          <div className="topbar-context">
            <span className="breadcrumb-muted">VECTOR2</span><span className="breadcrumb-slash">/</span><strong>{pageLabel}</strong>
            <span className="platform-pill"><Disc3 size={13} /> PS2 ARCHIVE</span>
          </div>
          <div className="topbar-actions">
            {page === "library" && <label className="search-box"><Search size={16} /><input ref={searchInputRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search library" aria-label="Search library" /><kbd>⌘ / CTRL K</kbd></label>}
            <button className="icon-button settings-mobile" aria-label="Settings" onClick={() => setSettingsOpen(true)}><Settings2 size={17} /></button>
            <button className="button button-primary button-compact" onClick={importGames}><Plus size={16} /> <span>Add games</span></button>
          </div>
        </header>

        <div className="page-scroll">
          {page === "library" && (
            <LibraryPage
              games={filteredGames}
              totalGames={library.length}
              showSamples={showSamples}
              playerName={playerName}
              isBrowser={isBrowser}
              onImport={importGames}
              onChoosePlayer={choosePlayer}
              onExploreCore={runDiagnostic}
              onSelectGame={setSelectedGame}
              onPlayGame={playGame}
            />
          )}
          {page === "core" && (
            <CorePage
              canvasRef={canvasRef}
              busy={busy}
              coreLoaded={coreLoaded}
              coreName={coreName}
              coreMessage={coreMessage}
              cycles={cycles}
              pc={pc}
              registers={registerValues}
              instructionText={instructionText}
              breakpoints={breakpoints}
              isBrowser={isBrowser}
              onLoadElf={() => elfInputRef.current?.click()}
              onRunDiagnostic={runDiagnostic}
              onRunProgram={runLoadedProgram}
              onStep={stepCore}
              onToggleBreakpoint={toggleBreakpoint}
              onStop={stopCore}
              onReset={resetCore}
            />
          )}
          {page === "releases" && <ReleasesPage onExploreCore={() => changePage("core")} />}
        </div>
      </main>

      {settingsOpen && (
        <SettingsModal
          playerName={playerName}
          showSamples={showSamples}
          isBrowser={isBrowser}
          onToggleSamples={() => setShowSamples((value) => !value)}
          onChoosePlayer={choosePlayer}
          onClose={() => setSettingsOpen(false)}
          onOpenCore={() => { setSettingsOpen(false); changePage("core"); }}
        />
      )}

      {selectedGame && (
        <GameDetails
          game={selectedGame}
          isBrowser={isBrowser}
          playerName={playerName}
          onClose={() => setSelectedGame(null)}
          onPlay={() => { void playGame(selectedGame); }}
          onImport={importGames}
        />
      )}

      {toast && (
        <div className={`toast toast-${toast.tone}`} role="status">
          <span className="toast-icon">{toast.tone === "success" ? <Check size={15} /> : <Info size={15} />}</span>
          <span>{toast.message}</span>
          <button onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={14} /></button>
        </div>
      )}
    </div>
  );
}

interface LibraryPageProps {
  games: DisplayGame[];
  totalGames: number;
  showSamples: boolean;
  playerName: string;
  isBrowser: boolean;
  onImport: () => void;
  onChoosePlayer: () => void;
  onExploreCore: () => void;
  onSelectGame: (game: DisplayGame) => void;
  onPlayGame: (game: DisplayGame) => void;
}

function LibraryPage({ games, totalGames, showSamples, playerName, isBrowser, onImport, onChoosePlayer, onExploreCore, onSelectGame, onPlayGame }: LibraryPageProps) {
  const featured = games.find((game) => game.id === "sample-odin-sphere") ?? games[0];
  return (
    <div className="page-content library-page">
      <section className="welcome-row">
        <div>
          <div className="eyebrow"><span className="eyebrow-line" /> YOUR PS2, REIMAGINED</div>
          <h1>Good games.<br /><em>Great memories.</em></h1>
          <p className="welcome-description">One home for your PlayStation 2 collection — organized by you, ready when you are.</p>
          <div className="welcome-actions">
            <button className="button button-primary" onClick={onImport}><Plus size={17} /> Add games</button>
            <button className="button button-quiet" onClick={onExploreCore}><Cpu size={16} /> Open Core Lab <ArrowRight size={15} /></button>
          </div>
          <div className="welcome-footnote"><ShieldCheck size={14} /> Your library stays on this device. No game files are bundled.</div>
        </div>
        <div className="welcome-art" aria-hidden="true">
          <div className="art-grid" />
          <div className="art-label art-label-top"><span>PLAY / REMEMBER</span><b>01—∞</b></div>
          <div className="art-disc art-disc-back"><div /></div>
          <div className="art-disc art-disc-front"><div className="disc-hole" /><div className="disc-stamp">PS2<br />MEMORY<br />CARD</div></div>
          <div className="art-crosshair"><span /><i /></div>
          <div className="art-label art-label-bottom"><span>VECTOR ARCHIVE</span><b>1994 — 2013</b></div>
          <div className="art-sparkle sparkle-a">✳</div><div className="art-sparkle sparkle-b">✳</div>
        </div>
      </section>

      <section className="stats-grid" aria-label="Library overview">
        <StatCard icon={<Gamepad2 size={17} />} label="IN YOUR LIBRARY" value={String(totalGames).padStart(2, "0")} foot={totalGames ? "Imported by you" : "Ready for your first game"} tone="mint" />
        <StatCard icon={<Zap size={17} />} label="2D FAVORITES" value={String(SAMPLE_GAMES.filter((game) => game.tag === "2D").length).padStart(2, "0")} foot="A few classics to explore" tone="orange" />
        <StatCard icon={<Cpu size={17} />} label="CORE STATUS" value="LAB" foot="Experimental MIPS runtime" tone="violet" />
        <button className="stat-card stat-emulator" onClick={onChoosePlayer}>
          <div className="stat-head"><span className="stat-icon stat-icon-blue"><Monitor size={17} /></span><span className={`connection-dot ${playerName ? "online" : ""}`} /></div>
          <div className="stat-value stat-value-label">{playerName ? "CONNECTED" : "PCSX2"}</div>
          <div className="stat-foot">{playerName || (isBrowser ? "Desktop app required" : "Connect emulator")}</div>
        </button>
      </section>

      <section className="shelf-section">
        <div className="section-heading">
          <div><div className="eyebrow section-eyebrow"><span className="eyebrow-line" /> THE SHELF</div><h2>{showSamples ? "Start with a classic." : "Your collection."}</h2></div>
          <div className="section-meta"><span>{games.length} {games.length === 1 ? "TITLE" : "TITLES"}</span><span className="meta-divider" /> <span className="sort-label">YOUR <b>COLLECTION</b></span></div>
        </div>
        {games.length > 0 ? (
          <div className="game-grid">
            {games.map((game) => <GameCard key={game.id} game={game} onDetails={() => onSelectGame(game)} onPlay={() => onPlayGame(game)} />)}
          </div>
        ) : (
          <div className="empty-library">
            <div className="empty-icon"><Disc3 size={23} /></div>
            <h3>{totalGames ? "No matches found" : "Your shelf is waiting."}</h3>
            <p>{totalGames ? "Try another title, genre, or format." : "Add a disc image from your own collection to get started."}</p>
            <button className="button button-primary" onClick={onImport}><Plus size={16} /> Add your first game</button>
          </div>
        )}
      </section>

      <section className="library-note">
        <div className="note-icon"><Info size={17} /></div>
        <div><strong>Vector2 is a library and launcher, not a source for game files.</strong><span>{isBrowser ? "Browser mode stores game names only. Launching disc images requires the desktop app and PCSX2." : "You provide your own game files and BIOS. Disc images launch in your PCSX2 installation."}</span></div>
        <button onClick={onExploreCore}>About the core <ArrowUpRight size={14} /></button>
      </section>

      {featured && <span className="visually-hidden">Featured title: {featured.title}</span>}
    </div>
  );
}

function StatCard({ icon, label, value, foot, tone }: { icon: ReactNode; label: string; value: string; foot: string; tone: string }) {
  return (
    <div className="stat-card">
      <div className="stat-head"><span className={`stat-icon stat-icon-${tone}`}>{icon}</span><span className="stat-dots">•••</span></div>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-foot">{foot}</div>
    </div>
  );
}

function GameCard({ game, onDetails, onPlay }: { game: DisplayGame; onDetails: () => void; onPlay: () => void }) {
  return (
    <article className="game-card">
      <button className={`game-cover cover-${game.palette}`} onClick={onDetails} aria-label={`Details for ${game.title}`}>
        <span className="cover-halo" /><span className="cover-orbit cover-orbit-one" /><span className="cover-orbit cover-orbit-two" />
        <span className="cover-topline"><span>VECTOR ARCHIVE</span><span>{game.year}</span></span>
        <span className="cover-mark">{game.mark}</span>
        <span className="cover-title">{game.title}</span>
        <span className="cover-bottom"><span>{game.genre}</span><span>PS2</span></span>
        {game.sample && <span className="sample-ribbon">SAMPLE</span>}
        {game.missing && <span className="missing-ribbon">FILE MISSING</span>}
      </button>
      <div className="game-meta-row">
        <button className="game-title-button" onClick={onDetails}><strong>{game.title}</strong><span>{game.studio} <i /> {game.tag ?? "PS2"}</span></button>
        <button className="game-action" onClick={onPlay} aria-label={game.sample ? `View ${game.title} details` : game.extension === "elf" ? `Load ${game.title}` : `Launch ${game.title}`}>
          {game.sample ? <ArrowUpRight size={16} /> : <Play size={15} fill="currentColor" />}
        </button>
      </div>
    </article>
  );
}

interface CorePageProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  busy: boolean;
  coreLoaded: boolean;
  coreName: string;
  coreMessage: string;
  cycles: number;
  pc: number;
  registers: number[];
  instructionText: string;
  breakpoints: number[];
  isBrowser: boolean;
  onLoadElf: () => void;
  onRunDiagnostic: () => void;
  onRunProgram: () => void;
  onStep: () => void;
  onToggleBreakpoint: () => void;
  onStop: () => void;
  onReset: () => void;
}

function CorePage({ canvasRef, busy, coreLoaded, coreName, coreMessage, cycles, pc, registers, instructionText, breakpoints, isBrowser, onLoadElf, onRunDiagnostic, onRunProgram, onStep, onToggleBreakpoint, onStop, onReset }: CorePageProps) {
  return (
    <div className="page-content core-page">
      <div className="page-title-row">
        <div><div className="eyebrow"><span className="eyebrow-line" /> VECTOR RUNTIME / EXPERIMENTAL</div><h1>Core <em>Lab.</em></h1><p>A small MIPS homebrew runtime with instruction stepping, breakpoints, and a live register view. Load a supported ELF or run the built-in diagnostic.</p></div>
        <div className="core-badge"><span className="core-pulse" /> MIPS / 32-BIT</div>
      </div>

      <section className="core-workbench">
        <div className="core-monitor-panel">
          <div className="monitor-toolbar">
            <div className="monitor-title"><span className={`monitor-led ${busy ? "active" : ""}`} /><span>CORE OUTPUT</span><span className="monitor-divider">/</span><span className="monitor-source">{coreLoaded ? coreName : "NO PROGRAM"}</span></div>
            <div className="monitor-size">{FRAMEBUFFER.width} × {FRAMEBUFFER.height}<span>·</span> RAM VIEW</div>
          </div>
          <div className="screen-frame">
            <div className="screen-side-label">VECTOR2 — SOFTWARE VIEW / NOT THE GS</div>
            <canvas ref={canvasRef} width={FRAMEBUFFER.width} height={FRAMEBUFFER.height} className="core-canvas" aria-label="Core framebuffer output" />
            {!coreLoaded && <div className="screen-placeholder"><span className="placeholder-symbol">V2</span><span>FRAMEBUFFER STANDBY</span></div>}
            <div className="screen-corner screen-corner-a" /><div className="screen-corner screen-corner-b" />
          </div>
          <div className="monitor-footer"><span><span className={`live-indicator ${busy ? "live" : ""}`} />{busy ? "EXECUTING INSTRUCTIONS" : coreLoaded ? "CORE HALTED / READY" : "AWAITING PROGRAM"}</span><span>RGBA · 32-BIT · LITTLE-ENDIAN</span></div>
        </div>

        <aside className="core-side-panel">
          <div className="panel-kicker">EXECUTION CONTROL <span>01 / 03</span></div>
          <h2>Make it <em>move.</em></h2>
          <p>Run the diagnostic or load an ELF. Step one instruction at a time, set a breakpoint at the current PC, and inspect all 32 general registers.</p>
          <div className="core-control-buttons">
            {busy ? (
              <button className="button button-stop" onClick={onStop}><Square size={15} fill="currentColor" /> Stop execution</button>
            ) : (
              <button className="button button-primary button-wide" onClick={onRunDiagnostic}><Play size={16} fill="currentColor" /> Run diagnostic <ArrowRight size={15} /></button>
            )}
            <div className="button-row">
              <button className="button button-outline" onClick={onLoadElf}><FileUp size={16} /> Load ELF</button>
              {coreLoaded && !busy && <button className="button button-outline" onClick={onStep} title="Execute one instruction"><ChevronRight size={15} /> Step</button>}
              {coreLoaded && !busy && <button className={`button button-outline button-breakpoint ${breakpoints.includes(pc) ? "breakpoint-active" : ""}`} onClick={onToggleBreakpoint} title={`Toggle breakpoint at ${formatHex(pc)}`}>{breakpoints.includes(pc) ? "BP ON" : "BP"}</button>}
              {coreLoaded && <button className="button button-outline button-square" onClick={onReset} aria-label="Reset core"><span className="reset-icon">↺</span></button>}
              {coreLoaded && !busy && <button className="button button-outline button-run" onClick={onRunProgram}><Play size={14} fill="currentColor" /> Run / continue</button>}
            </div>
          </div>
          <div className="core-state-line"><span className={`state-chip ${busy ? "state-running" : coreLoaded ? "state-ready" : ""}`}>{busy ? "RUNNING" : coreLoaded ? "READY" : "IDLE"}</span><span className="core-source-label">{coreName}</span></div>
          <div className="core-message">{coreMessage}</div>
          <div className="core-decode"><span>INSTRUCTION AT PC</span><code>{instructionText}</code></div>
          <div className="core-stats">
            <div><span>INSTRUCTIONS</span><strong>{formatNumber(cycles)}</strong></div>
            <div><span>PROGRAM COUNTER</span><strong>{formatHex(pc)}</strong></div>
            <div><span>MAIN RAM</span><strong>{RAM_BYTES / (1024 * 1024)} MiB</strong></div>
            <div><span>SCRATCHPAD</span><strong>{SCRATCHPAD_BYTES / 1024} KiB</strong></div>
          </div>
        </aside>
      </section>

      <section className="core-console">
        <div className="console-header"><div><Terminal size={16} /><span>CORE CONSOLE</span></div><span>SESSION LOG</span></div>
        <div className="console-entry"><span className="console-prompt">›</span><span>{coreMessage}</span><span className="console-time">{busy ? "LIVE" : "READY"}</span></div>
        <div className="console-entry console-muted"><span className="console-prompt">›</span><span>ELF32 / MIPS / 32 MiB RAM + 16 KiB scratchpad</span><span className="console-time">INFO</span></div>
      </section>

      <details className="register-panel">
        <summary><span><Cpu size={15} /> REGISTER INSPECTOR</span><span>{breakpoints.length} BREAKPOINT{breakpoints.length === 1 ? "" : "S"} <ChevronRight size={13} /></span></summary>
        <div className="register-decode"><span>DECODED AT {formatHex(pc)}</span><code>{instructionText}</code></div>
        <div className="register-grid">
          {GPR_NAMES.map((name, index) => <div className="register-cell" key={name}><span>{name}</span><strong>{formatHex(registers[index] ?? 0)}</strong></div>)}
        </div>
      </details>

      <section className="core-limit-note"><span className="limit-icon"><Info size={17} /></span><div><strong>This is a homebrew lab, not a full PS2 emulator.</strong><span>The core now maps 32 MiB RAM and 16 KiB scratchpad, with a useful MIPS subset and debugger. It still lacks the PS2 BIOS, Graphics Synthesizer, VUs, IOP, audio, and CD/DVD hardware. Commercial games — including 2D titles — need your own PCSX2 setup and BIOS. {isBrowser ? "In browser mode, use the desktop app for PCSX2 launch." : "Use Add games and launch a disc image through PCSX2."}</span></div><span className="limit-tag">SCOPE NOTE</span></section>
    </div>
  );
}

function ReleasesPage({ onExploreCore }: { onExploreCore: () => void }) {
  const latest = RELEASES[0];
  return (
    <div className="page-content releases-page">
      <section className="release-hero">
        <div className="release-hero-copy">
          <div className="eyebrow"><span className="eyebrow-line" /> PRODUCT JOURNAL / {CURRENT_VERSION}</div>
          <h1>Built in <em>public.</em></h1>
          <p>Small, clear updates as Vector2 grows from a library into a place to play, tinker, and learn.</p>
          <div className="release-hero-meta"><span className="release-version-pill"><span /> v{CURRENT_VERSION} PREVIEW</span><span>ENGINE PREVIEW CHANNEL</span></div>
        </div>
        <div className="release-hero-art" aria-hidden="true">
          <div className="release-grid" /><div className="release-ring ring-one" /><div className="release-ring ring-two" /><div className="release-ring ring-three" />
          <div className="release-orbit-dot" /><div className="release-cube"><span>V2</span></div><div className="release-stamp">BUILD<br /><b>01</b></div>
          <span className="release-art-coordinate">VECTOR CORE<br />ONLINE_</span>
        </div>
      </section>

      <section className="release-body">
        <div className="release-timeline">
          <div className="timeline-marker"><span /></div>
          <div className="release-entry-head"><div><span className="release-channel-label">LATEST BUILD</span><span className="release-date">· PREVIEW</span></div><span className="release-version">v{latest.version}</span></div>
          <h2>{latest.headline}</h2>
          <p className="release-summary">{latest.summary}</p>
          <div className="release-highlights">
            {latest.highlights.map((highlight, index) => (
              <article className="release-highlight" key={highlight.title}>
                <span className="highlight-index">0{index + 1}</span>
                <div><h3>{highlight.title}</h3><p>{highlight.description}</p></div>
                <Check size={15} className="highlight-check" />
              </article>
            ))}
          </div>
          <div className="release-foot"><span><Sparkles size={14} /> RELEASE NOTES</span><span>Vector2 · Preview build</span></div>
        </div>

        <aside className="release-side">
          <div className="release-side-card release-next-card"><span className="side-card-kicker">WHAT'S NEXT</span><div className="next-orbit"><Cpu size={24} /></div><h3>More of the machine.</h3><p>Next milestones will focus on accurate hardware coverage, stronger tests, and clearer boundaries between the core lab and PCSX2.</p><span className="roadmap-status"><span /> EXPLORING</span></div>
          <div className="release-side-card release-core-card"><div className="side-card-icon"><Activity size={17} /></div><span className="side-card-kicker">TRY THIS BUILD</span><h3>See the core work.</h3><p>Run the built-in framebuffer diagnostic in Core Lab.</p><button onClick={onExploreCore}>Open Core Lab <ArrowRight size={14} /></button></div>
          <div className="release-disclaimer"><ShieldCheck size={15} /><span>Release notes describe the preview app. Vector2 does not distribute PS2 games or BIOS files.</span></div>
        </aside>
      </section>

      <footer className="release-page-footer"><span>YOU'RE VIEWING THE CURRENT PREVIEW</span><span>VECTOR2 / CHANGELOG <ArrowUpRight size={12} /></span></footer>
    </div>
  );
}

interface SettingsModalProps {
  playerName: string;
  showSamples: boolean;
  isBrowser: boolean;
  onToggleSamples: () => void;
  onChoosePlayer: () => void;
  onClose: () => void;
  onOpenCore: () => void;
}

function SettingsModal({ playerName, showSamples, isBrowser, onToggleSamples, onChoosePlayer, onClose, onOpenCore }: SettingsModalProps) {
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="settings-modal modal-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <div className="modal-header"><div><span className="modal-kicker">VECTOR2 / PREFERENCES</span><h2 id="settings-title">Your setup.</h2></div><button className="modal-close" onClick={onClose} aria-label="Close settings"><X size={18} /></button></div>
        <div className="settings-group"><div className="settings-group-heading"><span className="settings-symbol"><Monitor size={17} /></span><div><strong>PCSX2 connection</strong><small>Launch PS2 disc images in your own emulator.</small></div></div>
          <div className="connection-panel"><span className={`connection-orb ${playerName ? "connected" : ""}`} /><div><strong>{playerName || (isBrowser ? "Desktop app required" : "No executable selected")}</strong><small>{playerName ? "Ready to receive game launches" : isBrowser ? "Browser mode cannot launch native apps" : "Choose a trusted PCSX2 executable"}</small></div><button className="button button-outline button-small" onClick={onChoosePlayer}>{playerName ? "Change" : "Choose"}</button></div>
          {isBrowser && <p className="settings-help">Open Vector2 in its Electron desktop build to set the PCSX2 executable and launch disc images.</p>}
        </div>
        <div className="settings-group"><div className="settings-group-heading"><span className="settings-symbol settings-symbol-violet"><LayoutGrid size={17} /></span><div><strong>Starter shelf</strong><small>Illustrative entries only — no game data or cover art is included.</small></div></div>
          <button className="toggle-row" onClick={onToggleSamples} aria-pressed={showSamples}><span><strong>Show sample titles</strong><small>Hide the starter entries from your library view.</small></span><span className={`toggle ${showSamples ? "toggle-on" : ""}`}><i /></span></button>
        </div>
        <div className="settings-group settings-engine-group"><div className="settings-group-heading"><span className="settings-symbol settings-symbol-orange"><Cpu size={17} /></span><div><strong>Vector Core</strong><small>Experimental 32-bit MIPS ELF lab.</small></div></div><p>It can run its built-in diagnostic and a limited set of homebrew ELF instructions. It does not boot commercial PS2 games.</p><button className="text-link" onClick={onOpenCore}>Open Core Lab <ArrowRight size={14} /></button></div>
        <div className="settings-modal-footer"><span><ShieldCheck size={14} /> Files stay on your device.</span><button onClick={onClose}>Done</button></div>
      </section>
    </div>
  );
}

function GameDetails({ game, isBrowser, playerName, onClose, onPlay, onImport }: { game: DisplayGame; isBrowser: boolean; playerName: string; onClose: () => void; onPlay: () => void; onImport: () => void }) {
  const canLaunch = !game.sample && !game.missing && (game.extension === "elf" || (!isBrowser && !!playerName));
  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="game-modal modal-panel" role="dialog" aria-modal="true" aria-labelledby="game-modal-title">
        <div className={`game-modal-art cover-${game.palette}`}><div className="modal-art-grid" /><span>{game.mark}</span><b>{game.title}</b><small>{game.genre}</small></div>
        <div className="game-modal-content"><button className="modal-close game-modal-close" onClick={onClose} aria-label="Close details"><X size={18} /></button>
          <span className="modal-kicker">{game.sample ? "STARTER SHELF / SAMPLE ENTRY" : `YOUR LIBRARY / ${game.extension.toUpperCase()}`}</span>
          <h2 id="game-modal-title">{game.title}</h2><p className="game-modal-subtitle">{game.studio} <i /> {game.year} <i /> {game.genre}</p>
          {game.sample ? <p className="game-modal-description">This is a sample library entry to help show how your shelf can look. Vector2 does not include this game or its artwork — add your own copy to launch it.</p> : game.extension === "elf" ? <p className="game-modal-description">This ELF will load into the experimental Vector Core. Only a limited MIPS instruction set is implemented; unsupported instructions stop with a diagnostic.</p> : <p className="game-modal-description">Your disc image stays where it is. {isBrowser ? "Open the desktop build and choose PCSX2 to launch it." : playerName ? `PCSX2 is connected as ${playerName}.` : "Choose your PCSX2 executable in Settings before launching."}</p>}
          <div className="game-modal-actions">{game.sample ? <button className="button button-primary" onClick={() => { onClose(); onImport(); }}><Plus size={16} /> Add your copy</button> : <button className="button button-primary" onClick={() => { onClose(); onPlay(); }} disabled={!canLaunch}><Play size={15} fill="currentColor" /> {game.extension === "elf" ? "Load in Core Lab" : "Launch with PCSX2"}</button>}<button className="button button-quiet" onClick={onClose}>Close</button></div>
          {game.missing && <p className="missing-note">This path is no longer available; re-import the file.</p>}
        </div>
      </section>
    </div>
  );
}

export default App;
