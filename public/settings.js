// 与原系统相同的 API、MQTT 协议；部署时可直接修改此文件。
window.SCADA_CONFIG = {
  apiBase: '/api',
  publishUrl: location.protocol + '//' + location.hostname + ':8893/',
  // 原管理端登录页；部署为 hash 路由时改成 /#/auth/login。
  loginUrl: 'http://192.168.0.28:5666/auth/login',
  updateTokenInterval: 5 * 60 * 1000,
  clientId: 'e5cd7e4891bf95d1d19206ce24a7b32e',
  mqttUrl: 'ws://192.168.0.215:8083/mqtt',
  pointTopic: '/pointId/data',
  gatewayTopicPrefix: '/gateway/data/',
}
