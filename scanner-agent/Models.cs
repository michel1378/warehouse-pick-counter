using System.Text.Json.Serialization;

namespace ScannerAgent;

internal sealed class AgentConfig
{
    public string BackendUrl { get; set; } = "";
    [JsonIgnore] public string EmployeeIdentifier { get; set; } = "";
    public string ScannerDevice { get; set; } = "";
    public ScannerFingerprint? Fingerprint { get; set; }
    public bool IsComplete => Uri.TryCreate(BackendUrl, UriKind.Absolute, out var uri) && (uri.Scheme == "https" || uri.IsLoopback);
}

internal sealed class EmployeeSession
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Role { get; set; } = "";
    public string[] Permissions { get; set; } = [];
    public DateTimeOffset VerifiedAt { get; set; }
    public ShiftState Shift { get; set; } = new();
    public bool ShiftUncertain { get; set; }
}

internal sealed record ScanEvent(
    [property: JsonPropertyName("event_id")] Guid EventId,
    [property: JsonPropertyName("barcode")] string Barcode,
    [property: JsonPropertyName("employee_identifier")] string EmployeeIdentifier,
    [property: JsonPropertyName("duration_ms")] int DurationMs,
    [property: JsonPropertyName("scanner_device")] string ScannerDevice,
    [property: JsonPropertyName("scanned_at")] DateTimeOffset? ScannedAt,
    [property: JsonPropertyName("input_metadata")] ScanInputMetadata? InputMetadata,
    [property: JsonPropertyName("shift_id")] Guid? ShiftId,
    [property: JsonPropertyName("timestamp"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] DateTimeOffset? LegacyTimestamp = null,
    [property: JsonPropertyName("average_interval_ms"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] double? LegacyAverageIntervalMs = null,
    [property: JsonPropertyName("source"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? LegacySource = null,
    [property: JsonPropertyName("durable_at")] DateTimeOffset? DurableAt = null,
    [property: JsonPropertyName("stock_mode"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? StockMode = null,
    [property: JsonPropertyName("stock_order_id"), JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] Guid? StockOrderId = null)
{
    public static ScanEvent Capture(RawScan scan, string employee, Guid? shift, DateTimeOffset scannedAt,
                                    string mode, Guid? orderId)
    {
        var stock = BarcodePolicy.IsStock(scan.Barcode);
        return new ScanEvent(Guid.NewGuid(), scan.Barcode, employee, scan.ElapsedMs, scan.DevicePath,
            scannedAt, new ScanInputMetadata(scan.AverageIntervalMs, "windows-agent"), shift,
            DurableAt: DateTimeOffset.UtcNow, StockMode: stock ? mode : null,
            StockOrderId: stock && mode == "pick" ? orderId : null);
    }
}

internal sealed record ScanInputMetadata(
    [property: JsonPropertyName("average_interval_ms")] double AverageIntervalMs,
    [property: JsonPropertyName("source")] string Source);

internal enum ConnectionState { Connected, NoInternet, ServerUnavailable, AuthorizationError, NotFound, ServerError, Waiting }

internal sealed class ScanResponse
{
    public Guid EventId { get; set; }
    public string? StockMode { get; set; }
    public bool Acknowledged { get; set; }
    public string Reason { get; set; } = "";
    public bool Success { get; set; }
    [JsonRequired] public string Result { get; set; } = "";
    public int OrdersToday { get; set; }
    public decimal EarningsToday { get; set; }
    public string Message { get; set; } = "";
    public double? LastIntervalSeconds { get; set; }
    public double? MedianIntervalSeconds { get; set; }
    public int IntervalCount { get; set; }
}

internal sealed class ReadinessResponse { public bool Ready { get; set; } public bool ScanReady { get; set; } public int Version { get; set; } }

internal sealed class ShiftState
{
    public Guid? Id { get; set; }
    [JsonRequired] public string EmployeeName { get; set; } = "—";
    [JsonRequired] public string Status { get; set; } = "none";
    public DateTimeOffset? StartedAt { get; set; }
    public DateTimeOffset? EndedAt { get; set; }
    public DateTimeOffset? PauseStartedAt { get; set; }
    public long ActiveSeconds { get; set; }
    public long TotalSeconds { get; set; }
    public long PauseSeconds { get; set; }
    public int PauseCount { get; set; }
    public int Orders { get; set; }
    public decimal Earnings { get; set; }
    public double? MedianIntervalSeconds { get; set; }
    public int IntervalCount { get; set; }
}
