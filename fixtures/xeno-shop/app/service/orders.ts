export default () => class Orders {
  list() { return []; }
  create(input: unknown) { return { input }; }
};
export type OrderService = { list(): unknown[]; create(input: unknown): unknown };
