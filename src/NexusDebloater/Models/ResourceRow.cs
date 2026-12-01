namespace NexusDebloater.Models;

/// <summary>One aggregated process row on the Resources page.</summary>
public sealed record ResourceRow(string Name, string Memory, string Cpu, string Instances);
