export function planRepair(graph) {
  return graph.edges
    .filter((edge) => edge.confidence === "AMBIGUOUS")
    .map((edge) => ({ type: "review", edge }));
}

export class KnowledgeBrainAgent {
  constructor(store) {
    this.store = store;
  }

  async heal() {
    const graph = await this.store.readGraph();
    return planRepair(graph);
  }
}
