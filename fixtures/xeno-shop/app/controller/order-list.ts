import type { OrderService } from '../service/orders.ts';

export default (app: any) => {
  const getOrders = () => app.service.orders as OrderService;
  return class Orders {
    list(ctx: any) {
      ctx.body = getOrders().list();
    }
    create(ctx: any) {
      const service = app.service.orders;
      ctx.body = service.create(ctx.request.body);
    }
  };
};
export type OrderController = InstanceType<ReturnType<typeof import('./order-list.ts').default>>;
