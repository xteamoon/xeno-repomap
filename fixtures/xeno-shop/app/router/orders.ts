import type { OrderController } from '../controller/order-list.ts';

export default (app: any, router: any) => {
  const orders = app.controller.orderList as OrderController;
  router.get('/api/orders', orders.list.bind(orders));
  router.post('/api/orders', ctx => orders.create(ctx));
  router.get('/api/ping', ctx => { ctx.body = 'ok'; });
};
