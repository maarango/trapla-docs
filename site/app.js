"use strict";

const config = window.TRAPLA_CONFIG || {};
const $ = (id) => document.getElementById(id);
const GENERIC_ERROR = "Something went wrong. Please try again shortly.";

function setMessage(id, text, isError = false) {
  $(id).textContent = text;
  $(id).classList.toggle("error", isError);
}

// ---- Tester request: works for everyone, with or without an account ----

function setUpTesterContact() {
  const address = config.testerContactEmail || "";
  if (!/^[^\s@]+@[^\s@]+$/.test(address)) {
    $("tester-unavailable").hidden = false;
    return;
  }
  const subject = "Request to join the TraPla Android test";
  const body = [
    "Hi,",
    "",
    "I'd like to test TraPla on Android.",
    "",
    "Google account on my Android phone: ",
    "",
    "Thanks",
  ].join("\n");
  $("tester-mailto").href =
    `mailto:${address}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  $("tester-address").textContent = address;
  $("tester-contact").hidden = false;
}

setUpTesterContact();

// ---- Accounts: hidden until Supabase is configured ----

const accountsReady = window.supabase && config.supabaseUrl && config.supabaseAnonKey &&
  !/YOUR-/.test(config.supabaseUrl + config.supabaseAnonKey);
if (accountsReady) startAccounts();

function startAccounts() {
  const db = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
  let session = null;
  let authMode = "signup";
  let recovering = false;

  function renderAuthMode() {
    const signup = authMode === "signup";
    $("auth-title").textContent = authMode === "forgot" ? "Reset your password" : signup ? "Create your account" : "Sign in";
    $("auth-submit").textContent = authMode === "forgot" ? "Send reset link" : signup ? "Create account" : "Sign in";
    $("auth-switch").textContent = signup ? "I already have an account" : authMode === "forgot" ? "Back to sign in" : "Create an account";
    $("auth-forgot").hidden = authMode !== "signin";
    $("password-field").hidden = authMode === "forgot";
    $("auth-password").required = authMode !== "forgot";
    $("password-hint").hidden = !signup;
    $("auth-password").autocomplete = signup ? "new-password" : "current-password";
    if (signup) $("auth-password").minLength = 10;
    else $("auth-password").removeAttribute("minlength");
    setMessage("auth-message", "");
  }

  function render() {
    const signedIn = Boolean(session);
    $("recovery-panel").hidden = !recovering;
    $("auth-panel").hidden = signedIn || recovering;
    $("account-panel").hidden = !signedIn || recovering;
    if (signedIn) $("account-email").textContent = session.user.email || "";
  }

  $("auth-switch").addEventListener("click", () => {
    authMode = authMode === "signup" ? "signin" : authMode === "forgot" ? "signin" : "signup";
    renderAuthMode();
  });
  $("auth-forgot").addEventListener("click", () => {
    authMode = "forgot";
    renderAuthMode();
  });

  $("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = $("auth-email").value.trim();
    const password = $("auth-password").value;
    const redirectTo = location.origin + location.pathname;
    $("auth-submit").disabled = true;
    setMessage("auth-message", "");
    try {
      if (authMode === "forgot") {
        const { error } = await db.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) throw error;
        setMessage("auth-message", "If that address has an account, we've sent a reset link.");
      } else if (authMode === "signup") {
        const { data, error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
        if (error) throw error;
        if (!data.session) setMessage("auth-message", "Check your inbox and click the link to verify your account.");
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw new Error("Wrong email or password, or the account isn't verified yet.");
      }
    } catch (error) {
      const known = error.name === "AuthWeakPasswordError" || authMode === "signin";
      setMessage("auth-message", known ? error.message : GENERIC_ERROR, true);
    } finally {
      $("auth-submit").disabled = false;
    }
  });

  $("recovery-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const { error } = await db.auth.updateUser({ password: $("recovery-password").value });
    if (error) {
      setMessage("recovery-message", error.message || GENERIC_ERROR, true);
      return;
    }
    recovering = false;
    render();
  });

  $("sign-out").addEventListener("click", () => db.auth.signOut());

  $("delete-account").addEventListener("click", async () => {
    if (!confirm("Delete your account? This can't be undone.")) return;
    try {
      const response = await fetch(`${config.supabaseUrl}/functions/v1/delete-account`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: config.supabaseAnonKey,
          Authorization: `Bearer ${session.access_token}`,
        },
        body: "{}",
      });
      if (!response.ok) throw new Error("delete failed");
      await db.auth.signOut({ scope: "local" });
      setMessage("auth-message", "Your account has been deleted.");
    } catch {
      setMessage("account-message", GENERIC_ERROR, true);
    }
  });

  db.auth.onAuthStateChange((event, newSession) => {
    session = newSession;
    if (event === "PASSWORD_RECOVERY") recovering = true;
    render();
  });

  renderAuthMode();
}
