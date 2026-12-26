const API = "http://localhost:8080";

// One place for every backend call. Throws the backend's own error text
// (e.g. "Insufficient balance") so each page can show it on screen.
async function api(path, method  = "GET", body = null) {
    let res;
    try  {
        const currentUser = getUser();
        const headers = { "Content-Type": "application/json" };
        if (currentUser && currentUser.token) headers.Authorization = "Bearer " + currentUser.token;
        res = await fetch(API + path, {
            method,
            headers,
            body: body ? JSON.stringify(body) : null,
        });
    }catch (e) {
        throw new Error("Cannot reach the server. Is the backend running?");
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
        localStorage.removeItem("user");
        window.location = "login.html";
        return;
    }
    if (!res.ok) throw new Error(data.error || "Something went wrong");
    return data;
}

function saveUser(user) { localStorage.setItem("user", JSON.stringify(user)); }

function getUser() {
    try { return JSON.parse(localStorage.getItem("user")); } catch { return null; }
}

function logout() {
    if (getUser()?.token) {
        api("/admin/logout", "POST").catch(() => {});
    }
    localStorage.removeItem("user");
    localStorage.removeItem("selectedAccount");
    window.location = "login.html";
}

// Calls at the top of every protected page. Sends you to login if nobody is signed in
function requireLogin(role) {
    const u = getUser();
    if (!u || (role && u.role !== role)) {
        window.location = "login.html";
        return null;
    }
    return u;
}

// 48250 -> "₹48,250.00"
function rupee(n) {
    return "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2});
}

// Stops server text from being treated as HTML when we put it into a page.
function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function formatDate(iso) {
    return new Date(iso).toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    });
}

function timeAgo(iso) {
    const s = Math.floor((Date.now() - new Date(iso)) / 1000);
    if (s < 60) return "Just now";
    const m = Math.floor(s / 60);
    if (m < 60) return m + " min ago";
    const h = Math.floor(m / 60);
    if (h < 24) return h + (h === 1 ? " hour ago": "hours ago");
    const d = Math.floor(h / 24);
    return d + (d === 1 ? " day ago" : " days ago"); 
}