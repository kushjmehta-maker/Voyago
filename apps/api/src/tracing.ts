// Must be imported before everything else in server.ts entrypoint
// Packages required: @opentelemetry/sdk-node @opentelemetry/auto-instrumentations-node
//   @opentelemetry/exporter-trace-otlp-http @opentelemetry/resources @opentelemetry/semantic-conventions

const enabled = process.env['OTEL_ENABLED'] === 'true'

if (enabled) {
  const { NodeSDK } = await import('@opentelemetry/sdk-node')
  const { getNodeAutoInstrumentations } = await import('@opentelemetry/auto-instrumentations-node')
  const { OTLPTraceExporter } = await import('@opentelemetry/exporter-trace-otlp-http')
  const { Resource } = await import('@opentelemetry/resources')
  const { SEMRESATTRS_SERVICE_NAME, SEMRESATTRS_SERVICE_VERSION } =
    await import('@opentelemetry/semantic-conventions')

  const sdk = new NodeSDK({
    resource: new Resource({
      [SEMRESATTRS_SERVICE_NAME]: 'voyago-api',
      [SEMRESATTRS_SERVICE_VERSION]: process.env['npm_package_version'] ?? '0.0.0',
    }),
    traceExporter: new OTLPTraceExporter({
      url: process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] ?? 'http://localhost:4318/v1/traces',
      headers: {
        'x-honeycomb-team': process.env['HONEYCOMB_API_KEY'] ?? '',
      },
    }),
    instrumentations: [getNodeAutoInstrumentations()],
  })

  sdk.start()

  process.on('SIGTERM', () => {
    sdk.shutdown().catch(() => undefined)
  })
}

export {}
