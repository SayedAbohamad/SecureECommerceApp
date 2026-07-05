using Xunit;

// Program.cs bootstraps a single process-wide static Serilog ReloadableLogger
// (Log.Logger = new LoggerConfiguration()...) and each WebApplicationFactory<Program>
// build re-enters that same top-level statement and freezes it. Building two factories
// concurrently (the default xUnit behavior: different test classes/collections run in
// parallel) races on that shared static logger and throws "the logger is already frozen."
// Disabling test parallelization for this assembly keeps every WebApplicationFactory<Program>
// build serialized so that race can't happen.
[assembly: CollectionBehavior(DisableTestParallelization = true)]
