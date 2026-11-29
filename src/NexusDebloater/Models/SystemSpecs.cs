using CommunityToolkit.Mvvm.ComponentModel;

namespace NexusDebloater.Models;

public partial class SystemSpecs : ObservableObject
{
    [ObservableProperty] private string _windowsEdition = "Detecting…";
    [ObservableProperty] private string _windowsVersion = "Detecting…";
    [ObservableProperty] private int    _buildNumber;
    [ObservableProperty] private string _architecture = "Detecting…";
    [ObservableProperty] private string _cpuName = "Detecting…";
    [ObservableProperty] private int    _cpuCores;
    [ObservableProperty] private int    _cpuThreads;
    [ObservableProperty] private string _gpuName = "Detecting…";
    [ObservableProperty] private string _ramTotalGb = "Detecting…";
    [ObservableProperty] private string _storageSummary = "Detecting…";
    [ObservableProperty] private int    _installedAppCount = -1;
    [ObservableProperty] private int    _startupEntryCount = -1;
    [ObservableProperty] private int    _runningServiceCount = -1;
    [ObservableProperty] private bool   _isDomainJoined;
    [ObservableProperty] private string _computerName = Environment.MachineName;
    [ObservableProperty] private string _userName = Environment.UserName;
    [ObservableProperty] private string _scanStatus = "Not scanned yet";
    [ObservableProperty] private DateTime _scannedAt;
}