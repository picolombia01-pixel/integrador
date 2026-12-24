const form = document.getElementById("form-login");
const mensaje = document.getElementById("mensaje");

form.addEventListener("submit", async (e) => {
    e.preventDefault();
    mensaje.hidden = true;
    try {
        const res = await fetch("/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ usuario: form.usuario.value.trim(), clave: form.clave.value }),
        });
        const datos = await res.json();
        if (res.ok && datos.ok) return (location.href = "/");
        mensaje.textContent = datos.mensaje || "No se pudo ingresar.";
    } catch {
        mensaje.textContent = "No se pudo comunicar con el servidor.";
    }
    mensaje.hidden = false;
});
