// Detalles en vivo de la portada. Si la API no responde, la página sigue completa sin ellos.
(function () {
  var cfg = window.PARKEAYA || {};

  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());

  // Botones "Descargar": apuntan a /descargar/, que muestra instrucciones y descarga el APK.
  // En Android vamos directo al archivo para ahorrar un paso.
  var isAndroid = /Android/i.test(navigator.userAgent);
  if (isAndroid && cfg.apk) {
    document.querySelectorAll('a[href="/descargar/"]').forEach(function (a) {
      a.setAttribute("href", cfg.apk);
      a.setAttribute("download", "ParkeaYa.apk");
    });
  }

  // Cuántas cocheras están publicadas y cuántos espacios quedan libres ahora.
  var live = document.getElementById("live");
  if (!live || !cfg.api || !window.fetch) return;
  var c = cfg.center || { lat: -13.1588, lng: -74.2232 };
  var ctrl = "AbortController" in window ? new AbortController() : null;
  var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 4000);

  fetch(cfg.api + "/sedes?lat=" + c.lat + "&lng=" + c.lng + "&radius=8&limit=100", { signal: ctrl ? ctrl.signal : undefined })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      clearTimeout(timer);
      if (!data || !data.sedes || !data.sedes.length) return;
      var sedes = data.sedes.length;
      var libres = data.sedes.reduce(function (n, s) { return n + (s.availableNow > 0 ? s.availableNow : 0); }, 0);
      var txt = sedes === 1 ? "1 cochera en Huamanga" : sedes + " cocheras en Huamanga";
      txt += libres === 1 ? ", 1 espacio libre ahora." : ", " + libres + " espacios libres ahora.";
      live.textContent = txt;
      live.hidden = false;
    })
    .catch(function () { clearTimeout(timer); });
})();
