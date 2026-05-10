export class MemoryStore {
  constructor(adapter) {
    this.adapter = adapter;
  }

  async writeAuditEvent(event) {
    return this.adapter.append("audit-log.jsonl", JSON.stringify(event));
  }

  async writeResolution(resolution) {
    await this.writeAuditEvent({ type: "resolution.write", resolution });
    return this.adapter.write("resolutions.json", resolution);
  }
}
