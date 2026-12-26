# Daylight rebuild — page contract (working note)

This is the shared contract for the 1.0.0 Daylight reconstruction. It tells each
page which resources exist, which service APIs are real, and which public members
the shell calls. It is a working note, not user documentation.

## Design language

- Light-first warm cream workspace. Never hardcode a dark-only colour in a view.
  Use `{DynamicResource Key}` for every surface, text, border and status brush.
- Palette keys: `App.Background`, `Surface.Card`, `Surface.CardHover`,
  `Surface.Panel`, `Surface.Inset`, `Surface.Hover`, `Surface.Selected`,
  `Surface.Sidebar`, `Surface.Titlebar`, `Surface.Border`, `Surface.BorderStrong`,
  `Text.Primary`, `Text.Secondary`, `Text.Muted`, `Text.Faint`, `Text.OnAccent`,
  `Accent.Brush`, `Accent.Soft`, `Accent.Deep`, `Accent.Tint`, `Accent.TintStrong`,
  `Accent.Border`, `Accent.BorderSoft`, `Accent.OnColor`, `Focus.Brush`,
  `Success.Brush/Tint/Rim`, `Warning.Brush/Tint/TintRim`, `Danger.Brush/Tint/Rim`,
  `Info.Brush/Tint/Rim`, `Track.Background`, `Card.RimHot`, `Dot.Lattice`,
  `Gold.Brush/Tint/TintRim` (compatibility aliases for warning).
- Styles (all in `Assets/Styles/FluentDark.xaml`): `CardBorder`,
  `CardBorder.Tight`, `SectionCard`, `SectionCardFlat`, `PageIconTile`, `IconTile`,
  `MetricTitle`, `SectionHead`, `SectionNote`, `Hairline`, `DataRow`, `Tile`,
  `TileLabel`, `TileValue`, `Pill`, `PillText`, `PillAccent`, `PillSuccess`,
  `PillWarn`, `PillDanger`, `MetricStrip`, `MetricCell`, `MetricCellLabel`,
  `MetricCellValue`, `MetricCellNote`, `TableHead`, `TableHeadText`, `InsetField`,
  `LinkRow`, `WarnNote`, `InfoNote`, `Kbd`, `GlassPanel`, `PageSub`, `PageKicker`,
  `Eyebrow`, `Micro`, `Body`, `Caption`, `H0`, `H1`, `H2`, `Metric`, `ValueLg`,
  `Mono`, `Glyph` (legacy only), `PrimaryButtonStyle`, `DangerButtonStyle`,
  `GhostButton`, `IconButton`, `MicroButton`, `BuildChipButton`, `ChipToggle`,
  `ToggleSwitch` (use `ctl:SwitchToggle` with this style), `CaptionButton`,
  `CaptionCloseButton`, `EmptyNotice`, `SlimBar`, `SkeletonBar`, `SoftComboBox`.
- Icons (`PathGeometry` keys, draw with `Path Data="{StaticResource Ico.X}"`,
  `Stretch="Uniform"`, `StrokeThickness` = clamp(1.6 * px / 24, 1, 1.6), round caps
  and joins, stroke a text/accent brush): `Ico.Home`, `Ico.Health`, `Ico.Installed`,
  `Ico.Review`, `Ico.Debloat`, `Ico.Components`, `Ico.Cleanup`, `Ico.Startup`,
  `Ico.Gauge`, `Ico.Privacy`, `Ico.Storage`, `Ico.Machine`, `Ico.Activity`,
  `Ico.Restore`, `Ico.Diagnostics`, `Ico.Settings`, `Ico.Resources`, `Ico.Bolt`,
  `Ico.Shield`, `Ico.Spark`, `Ico.Arrow`, `Ico.ArrowUp`, `Ico.ArrowLeft`,
  `Ico.External`, `Ico.Check`, `Ico.Disk`, `Ico.Cpu`, `Ico.Gpu`, `Ico.Ram`,
  `Ico.Download`, `Ico.Apps`, `Ico.Info`, `Ico.Search`, `Ico.Close`,
  `Ico.Minimize`, `Ico.Maximize`, `Ico.RestoreWindow`, `Ico.ChevronDown`,
  `Ico.ChevronRight`, `Ico.ChevronLeft`, `Ico.Refresh`, `Ico.Copy`, `Ico.Folder`,
  `Ico.Warning`, `Ico.Play`, `Ico.Pause`, `Ico.Filter`, `Ico.Sort`, `Ico.Dots`,
  `Ico.Plus`, `Ico.List`, `Ico.Sun`, `Ico.Moon`, `Ico.Lock`, `Ico.Backup`,
  `Ico.Trash`.
- Page header pattern: `Grid Margin="0,0,0,22"` two columns; left has a
  `Border Style="{StaticResource PageIconTile}"` with a 20 px `Ico.*` path
  (`Stroke="{DynamicResource Accent.Soft}"`, thickness 1.33), then kicker
  (`PageKicker`), title (`H0`), subtitle (`PageSub`). Right column holds actions.
  A page root is a vertical `StackPanel` (so the shell can stagger its children).
- Type floor: 10.5 px labels, 12 px captions, 13 px body. Do not use 9 px text.
- Motion: respect `MotionPolicy.Enabled` for any animation. Prefer quiet, short
  transitions; pages are already staggered by the shell. Do not add perpetual
  decorative animation. Progress indicators may be indeterminate while work runs.
- Dialogs: use `ConfirmDialog.Ask(Window.GetWindow(this), kicker, title, message,
  confirmText, warning, detail, danger)` before any destructive action. For
  simple information use `NoticeDialog.Show(title, message, detail, error)`.
- Every number shown must be real. `double.NaN` means show `n/a`. No fake data,
  placeholder rows, fake buttons or invented percentages.

## Services available (all implemented)

- `InstalledAppsService` (`Services/Detection/InstalledAppsService.cs`):
  - `AppInventory? Cached`
  - `Task<AppInventory> ScanAsync(bool force = false, CancellationToken ct = default)`
  - `Task<UninstallOutcome> UninstallAsync(InstalledApp app, CancellationToken ct = default)`
  - `void Invalidate()`
  - `InstalledApp` (`Models/InstalledApp.cs`): `Id, Name, Publisher, Version,
    Subtitle, Source (Desktop/Store), SourceLabel, Risk (Safe/Caution/Protected),
    RiskLabel, RiskDetail, RiskReason, IsRemovable, RemovalLabel, SizeText,
    InstalledText, LocationText, Category, SearchText, PackageFullName,
    InstallLocation`.
  - `AppInventory`: `Apps, ScannedAt, RegistryError, PackageError, RemovableCount, Available`.
- `CleanupService` (`Services/CleanupService.cs`):
  - `CleanupScan? Cached`
  - `Task<CleanupScan> ScanAsync(bool force = false, IProgress<string>? progress = null, CancellationToken ct = default)`
  - `Task<CleanupReport> CleanAsync(IReadOnlyList<CleanupCategoryResult> selected, IProgress<CleanupProgress>? progress = null, CancellationToken ct = default)`
  - `CleanupCategoryResult`: `Key, Title, Description, Location, Note, Bytes, Files,
    SelectedByDefault, IsRecycleBin, IsSelected, SizeText, CountText`.
  - `CleanupReport`: `Succeeded, CompletedAt, Duration, BytesReclaimed, DurationText,
    ReclaimedText, FilesProcessed, FilesDeleted, FilesSkipped, ErrorCount, Summary, Detail`.
  - `CleanupProgress`: `Title, Phase, FilesDone, FilesTotal, Indeterminate`.
  - `CleanupService.Invalidate()`, `CleanupService.FormatBytes(long)`.
- `ActivityLog` + `ActivityRecord` (`Services/ActivityLog.cs`):
  - `IReadOnlyList<ActivityRecord> All()`, `ActivityRecord Add(action, target, result, detail, kind, succeeded, undoLabel, undoPayload)`, `void Clear()`, `bool RemoveUndo(id)`, `int HistoryRetentionDays()`, `event Changed`.
  - `ActivityRecord`: `Id, Timestamp, TimeText, Action, Target, Result, ResultLabel,
    Detail, Kind, Succeeded, CanUndo, UndoLabel, UndoPayload`.
- `BackupService` (`Services/BackupService.cs`): `string Folder`, `Task<BackupInfo> CreateAsync()`, `IReadOnlyList<BackupInfo> List()`. `BackupInfo`: `FileName, FullPath, CreatedAt, TimeText, SizeBytes, SizeText`.
- `StartupInventory` (`Services/Detection/StartupInventory.cs`): `StartupInventoryResult Read()` synchronous; `Entries`, `Available`, `Complete`; `StartupEntry(Name, Command, Location, Enabled, TargetExists)`.
- `WindowsComponentsService` (`Services/WindowsComponentsService.cs`):
  `Task<ComponentsSnapshot> ScanAsync(CancellationToken ct = default)`;
  `ComponentsSnapshot(ScannedAt, Features, Protected, FeaturesAvailable, FeatureError, Elevated)`;
  `OptionalFeatureInfo(Name, DisplayName, State)`; `ProtectedComponentInfo(Name, State, Note)`.
- `StorageService` (`Services/StorageService.cs`): `IReadOnlyList<DriveCardInfo> GetDrives()`,
  `string DefaultFolder()`, `DirectoryView ReadDirectory(string path)`;
  `DriveCardInfo(Root, Label, Title, FileSystem, Kind, TotalBytes, FreeBytes, UsedPercent, BarValue, UsedText, FreeText, TotalText, PercentText, Available)`;
  `StorageEntry(Name, FullPath, IsFolder, TypeText, SizeText, ModifiedText, IconKey, Secondary)`;
  `DirectoryView(Path, ParentPath, Entries, Error, Summary)`.
- `SystemDetails` (`Services/SystemDetails.cs`): `IsElevated()`, `UptimeText()`,
  `BootTimeText()`, `IReadOnlyList<SystemDetailRow> EnvironmentRows()`.
- `ProtectionProbe`: `Task<ProtectionSnapshot> CheckAsync()`; `ProtectionSnapshot(Checked, Enabled, UpToDate, Products, Summary, Detail, BadgeColorKey)`.
- `LiveSnapshot` (`Models/LiveSnapshot.cs`): `Cpu, Gpu, CpuTempC, GpuTempC, RamPercent,
  RamUsedBytes, RamTotalBytes, DiskPercent, DiskUsedBytes, DiskTotalBytes, DiskRoot, At,
  CpuText, GpuText, RamText, DiskText, RamBytesText, DiskBytesText`.
- `SystemSpecs` (`Models/SystemSpecs.cs`): `WindowsEdition, WindowsVersion, BuildNumber,
  Architecture, CpuName, CpuCores, CpuThreads, GpuName, RamTotalGb, StorageSummary,
  InstalledAppCount, StartupEntryCount, RunningServiceCount, IsDomainJoined,
  ComputerName, UserName, ScanStatus, ScannedAt`.
- `DebloatPlanner.Build()` returns `DebloatPlan(Matches, CatalogueSize, Error)` with
  `DebloatCandidate(Name, AppId, Recommendation, SelectedByDefault, Description)`.
- `AppInfo`: `Display`, `ShortDisplay`, `FullDisplay`, `StampValue`, `BuildClock`,
  `BuildTimeText`, `BuildKind`, `BuildNote`, `BuildReport`, `DataFolder`, `State`.
- `MotionPolicy.Enabled`, `MotionPolicy.Reduced`.
- `CommandRunner.OpenShellTarget(string target)` opens an ms-settings page, folder
  or URL with the shell. `CommandRunner.RunPowerShellAsync(script, timeoutMs)`.
- `ThemeService`: `Mode (ThemeMode.Light/Dark/System)`, `Accent (AccentPreset)`,
  `IsDark`, `ModeName`, `SetMode`, `SetAccent`, `ToggleLightDark`.

## Shell ↔ page contracts

Every page is a `UserControl` in namespace `NexusDebloater.Views` with a public
parameterless constructor. The shell creates pages lazily. Exact public members:

```csharp
OverviewPage:      events NavigateRequested(string), RescanRequested, CleanupScanRequested;
                   ApplySpecs(SystemSpecs?, DateTime?), ApplyLive(LiveSnapshot),
                   ApplyInventory(AppInventory?, bool loading), ApplyCleanup(CleanupScan?, bool scanning),
                   ApplyProtection(ProtectionSnapshot), RefreshActivity(), Activate()
HealthPage:        event NavigateRequested(string); ApplySpecs(SystemSpecs?),
                   ApplyLive(LiveSnapshot), ApplyProtection(ProtectionSnapshot), Activate()
PerformancePage:   events PauseChanged(bool), ToastRequested(string, bool);
                   ApplySpecs(SystemSpecs?), ApplyLive(LiveSnapshot), SetActive(bool),
                   SetPaused(bool), SetDefaultSeries(bool gpu)
StartupPage:       event ToastRequested(string, bool); Task RefreshAsync(bool force = false),
                   SetActive(bool)
InstalledAppsPage: events ToastRequested(string, bool), InventoryChanged;
                   Task RefreshAsync(bool force = false), FocusApp(string query), SetActive(bool)
DebloatPage:       events ToastRequested(string, bool), OpenInstalledRequested(string query);
                   Task RefreshAsync(bool force = false), SetActive(bool)
CleanupPage:       events ToastRequested(string, bool), CleanupChanged;
                   Task RefreshAsync(bool force = false), SetActive(bool)
PrivacyPage:       event ToastRequested(string, bool); no required methods
ComponentsPage:    event ToastRequested(string, bool); Task RefreshAsync(bool force = false),
                   SetActive(bool)
StoragePage:       event ToastRequested(string, bool); SetActive(bool)
SystemInfoPage:    event ToastRequested(string, bool); ApplySpecs(SystemSpecs?), SetActive(bool)
ActivityPage:      event ToastRequested(string, bool); Refresh(), SetActive(bool)
RestorePage:       events ToastRequested(string, bool), UndoRequested(ActivityRecord);
                   Task RefreshAsync(), SetActive(bool)
DiagnosticsPage:   events ToastRequested(string, bool), RescanRequested, ExportRequested,
                   ClearCacheRequested, ClearHistoryRequested; Refresh(), SetActive(bool)
SettingsPage:      owned by the shell author.
```

Events use `event Action<...>?`. Pages must never reach into `MainWindow`.
