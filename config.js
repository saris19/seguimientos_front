/* Runtime configuration of the web interface.
   apiBaseUrl: leave it empty when the API is served from the same domain
   (single-service mode, or a proxy/rewrite such as vercel.json or nginx.conf).
   Set it to the API URL when the frontend is hosted on its own, e.g.
   "https://procesia-api.onrender.com" (the API must allow that origin in ALLOWED_ORIGINS). */
window.PROCESIA_CONFIG = {
  apiBaseUrl: "",
};
