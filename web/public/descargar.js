// Página /descargar: en Android la descarga empieza sola; en otros equipos explica qué hacer.
(function () {
  var cfg = window.PARKEAYA || {};
  var a = document.getElementById("apk");
  var estado = document.getElementById("estado");
  if (!a || !estado) return;
  if (cfg.apk) a.href = cfg.apk;

  var ua = navigator.userAgent;
  if (/Android/i.test(ua)) {
    estado.textContent = "Tu descarga empezará en unos segundos. Si no empieza, toca el botón.";
    setTimeout(function () { window.location.href = a.href; }, 900);
  } else if (/iPhone|iPad|iPod/i.test(ua)) {
    estado.textContent = "Todavía no hay versión para iPhone. Abre esta página desde un celular Android.";
  } else {
    estado.textContent = "Escanea el código con tu celular Android o descarga el instalador aquí y pásalo a tu teléfono.";
  }
})();
