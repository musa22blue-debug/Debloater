// Code Companion update feed site: static files served straight from the assets store.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
