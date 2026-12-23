/* Connection, login, teams and online storage for Sprint Slayer, using Supabase.
   index.html calls SlayerOnline.start() and then only talks to the store it returns. */
window.SlayerOnline = (() => {
  const saved = (k) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  };
  // config.js wins. Otherwise use what was typed on the Connect screen.
  const builtIn = !!window.SLAYER_CONFIG?.url;
  let cfg = window.SLAYER_CONFIG || {};
  if (!builtIn)
    try {
      cfg = JSON.parse(saved("ss-cfg")) || {};
    } catch {}
  const configured = !!(cfg.url && cfg.key && window.supabase);
  // The Windows and Android apps serve these files from inside the app, on made-up addresses.
  const native = /^(sprintslayer\.example|appassets\.androidplatform\.net)$/.test(location.hostname);
  const $ = (id) => document.getElementById(id);
  const BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  let sb, user, team;

  const plain = (e) => {
    const m = e?.message || "";
    if (/invalid login/i.test(m)) return "Wrong email or password.";
    if (/not confirmed/i.test(m)) return "Open the link in your email first, then sign in.";
    if (/already registered/i.test(m)) return "That email already has an account. Sign in instead.";
    if (/not.?authorized/i.test(m + e?.code))
      return "The database can't email that address yet. See Accounts for teammates in the README.";
    if (/rate limit/i.test(m)) return "Too many tries. Wait a few minutes, then try again.";
    if (/expired|invalid.*(token|otp)/i.test(m)) return "That code is wrong or has expired.";
    if (/fetch|network/i.test(m)) return "Can't reach the server. Check your internet.";
    return m || "Something went wrong. Try again.";
  };
  const need = ({ data, error }) => {
    if (error) throw error;
    return data;
  };

  /* ---------- the last board, kept on this device so the app opens at once ---------- */
  const KEEP = "ss-last/";
  const forget = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith(KEEP))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
  };
  const keep = (l) => {
    try {
      localStorage.setItem(KEEP + l.key, JSON.stringify([...l.rows.values()]));
    } catch {}
  };
  const kept = (key) => {
    try {
      return JSON.parse(localStorage.getItem(KEEP + key)) || [];
    } catch {
      return [];
    }
  };
  const inTime = (promise, ms) =>
    Promise.race([promise, new Promise((_, no) => setTimeout(() => no({ message: "network" }), ms))]);

  /* ---------- storage ---------- */
  // The app's paths become a space (person or team), a kind (tasks, sprints...) and an id.
  function locate(path) {
    const p = path.split("/");
    if (p[0] === "team") return { space: team?.id || null, kind: p[2], id: p[3] };
    return { space: p[2], kind: p[3] === "private" ? "roles" : p[4], id: p[5] };
  }

  function createStore() {
    const lists = new Map(); // "space/kind" -> { rows, ok, err, pending, seq, timer }
    const urls = new Map(); // "space/photo" -> { url, until }
    let current = null;

    const emit = (l, cached) => l.ok([...l.rows.values()], cached);
    async function sign(space, ids) {
      const now = Date.now(),
        old = ids.filter((id) => !(urls.get(space + "/" + id)?.until > now));
      if (!old.length) return;
      const { data } = await sb.storage.from("proof").createSignedUrls(
        old.map((id) => space + "/" + id),
        3600,
      );
      for (const f of data || [])
        if (f.signedUrl) urls.set(f.path, { url: f.signedUrl, until: now + 3000e3 });
    }
    async function load(l) {
      const seq = ++l.seq;
      try {
        const rows = [];
        for (let from = 0; ; from += 1000) {
          const part = need(
            await sb
              .from("docs")
              .select("id,data")
              .eq("space", l.space)
              .eq("kind", l.kind)
              .order("id")
              .range(from, from + 999),
          );
          rows.push(...part);
          if (part.length < 1000) break;
        }
        const photos = rows.map((r) => r.data.photo).filter(Boolean);
        if (photos.length) await sign(l.space, photos).catch(() => {});
        // a save that started meanwhile makes this answer out of date; that save loads again
        if (seq !== l.seq || l.pending || !lists.has(l.key)) return;
        l.rows = new Map(rows.map((r) => [r.id, { ...r.data, id: r.id }]));
        keep(l);
        emit(l, false);
      } catch {
        l.timer = setTimeout(() => lists.has(l.key) && load(l), 8000);
      }
    }
    const soon = (l) => {
      clearTimeout(l.timer);
      l.timer = setTimeout(() => lists.has(l.key) && load(l), 200);
    };

    const refresh = () => lists.forEach(soon);
    sb.channel("docs")
      .on("postgres_changes", { event: "*", schema: "public", table: "docs" }, (e) => {
        const r = e.new?.space ? e.new : e.old,
          l = r && lists.get(r.space + "/" + r.kind);
        if (l) soon(l);
      })
      .subscribe((s) => s === "SUBSCRIBED" && refresh());
    addEventListener("online", refresh);
    document.addEventListener("visibilitychange", () => document.hidden || refresh());
    setInterval(() => document.hidden || refresh(), 60000); // safety net if live updates drop

    return {
      watch(path, ok) {
        const { space, kind } = locate(path);
        if (kind !== "roles") current = space;
        if (!space) {
          const t = setTimeout(() => ok([], false));
          return () => clearTimeout(t);
        }
        const key = space + "/" + kind,
          l = { key, space, kind, ok, rows: new Map(), pending: 0, seq: 0 };
        lists.set(key, l);
        const last = kept(key);
        if (last.length) {
          l.rows = new Map(last.map((x) => [x.id, x]));
          setTimeout(() => lists.get(key) === l && l.seq < 2 && emit(l, true));
        }
        load(l);
        return () => {
          clearTimeout(l.timer);
          if (lists.get(key) === l) lists.delete(key);
        };
      },
      async write(path, op, data) {
        const { space, kind, id } = locate(path);
        if (!space) throw { code: "no_team" };
        const l = lists.get(space + "/" + kind),
          at = { space, kind, id };
        if (l) {
          // show the change at once, then save it
          l.pending++;
          if (op === "delete") l.rows.delete(id);
          else if (op === "set") l.rows.set(id, { ...data, id });
          else if (l.rows.has(id)) l.rows.set(id, { ...l.rows.get(id), ...data });
          if (data?.photo) await sign(space, [data.photo]).catch(() => {});
          emit(l, false);
        }
        try {
          if (op === "delete")
            need(await sb.from("docs").delete().eq("space", space).eq("kind", kind).eq("id", id));
          else if (op === "set") need(await sb.from("docs").upsert({ ...at, data }));
          else if (!need(await sb.rpc("patch_doc", { p_space: space, p_kind: kind, p_id: id, p_data: data })))
            throw { code: "gone" };
        } finally {
          if (l) {
            l.pending--;
            soon(l);
          }
        }
      },
      async upload(blob) {
        if (!current) throw { message: "Join a team first." };
        const id = crypto.randomUUID() + ".jpg";
        const { error } = await sb.storage
          .from("proof")
          .upload(current + "/" + id, blob, { contentType: "image/jpeg" });
        if (error) throw { message: plain(error) };
        return id;
      },
      async removeFile(id) {
        need(await sb.storage.from("proof").remove([current + "/" + id]));
      },
      fileUrl: (id) => urls.get(current + "/" + id)?.url || BLANK,
    };
  }

  /* ---------- sign in ---------- */
  const MODES = {
    in: { title: "Sign <em>in</em>", go: "Sign in", other: "Create an account", next: "up" },
    up: { title: "Join the <em>fight</em>", go: "Create account", other: "I have an account", next: "in" },
    forgot: { title: "New <em>password</em>", go: "Email me a link", other: "Back to sign in", next: "in" },
    code: { title: "New <em>password</em>", go: "Save password", other: "Back to sign in", next: "in" },
    reset: { title: "New <em>password</em>", go: "Save password", other: "", next: "in" },
  };
  let how = "in";
  function form(m, msg = "") {
    how = m;
    const c = MODES[m];
    $("a-title").innerHTML = c.title;
    $("a-go").textContent = c.go;
    $("a-other").textContent = c.other;
    $("a-other").hidden = !c.other;
    $("a-forgot").hidden = m !== "in";
    $("a-namel").hidden = m !== "up";
    $("a-name").required = m === "up";
    $("a-maill").hidden = m === "reset";
    $("a-mail").required = m !== "reset";
    $("a-codel").hidden = m !== "code";
    $("a-code").required = m === "code";
    $("a-db").hidden = builtIn || m !== "in";
    $("a-form").hidden = false;
    $("c-form").hidden = true;
    $("a-passl").hidden = m === "forgot";
    $("a-pass").required = m !== "forgot";
    $("a-pass").minLength = m === "in" ? 1 : 8;
    $("a-pass").autocomplete = m === "in" ? "current-password" : "new-password";
    $("a-msg").textContent = msg;
    document.body.classList.add("out");
    $("auth").hidden = false;
  }
  const home = () => location.origin + location.pathname;
  async function submit(e) {
    e.preventDefault();
    const email = $("a-mail").value.trim(),
      password = $("a-pass").value;
    $("a-go").disabled = true;
    $("a-msg").textContent = "One moment…";
    try {
      if (how === "in") {
        need(await sb.auth.signInWithPassword({ email, password }));
        location.reload();
      } else if (how === "up") {
        const d = need(
          await sb.auth.signUp({
            email,
            password,
            options: {
              data: { name: $("a-name").value.trim() },
              ...(native ? {} : { emailRedirectTo: home() }),
            },
          }),
        );
        if (d.session) location.reload();
        else
          form("in", "Almost done. Open the link we sent to " + email + ", then come back here and sign in.");
      } else if (how === "forgot") {
        need(await sb.auth.resetPasswordForEmail(email, native ? {} : { redirectTo: home() }));
        if (native) form("code", "Type the code from the email we sent you.");
        else form("in", "If that email has an account, a link is on its way.");
      } else if (how === "code") {
        need(await sb.auth.verifyOtp({ email, token: $("a-code").value.trim(), type: "recovery" }));
        need(await sb.auth.updateUser({ password }));
        location.reload();
      } else {
        need(await sb.auth.updateUser({ password }));
        location.replace(home());
      }
    } catch (err) {
      $("a-msg").textContent = plain(err);
    } finally {
      $("a-pass").value = "";
      $("a-go").disabled = false;
    }
  }

  /* ---------- connect to a database ---------- */
  const PREFIX = "SLAYER-";
  const setupCode = () => PREFIX + btoa(JSON.stringify([cfg.url, cfg.key]));
  function readCode(t) {
    try {
      const [url, key] = JSON.parse(atob(t.trim().replace(PREFIX, "")));
      return { url, key };
    } catch {
      throw { message: "That setup code isn't complete. Copy all of it and try again." };
    }
  }
  function isSecret(key) {
    if (/^sb_secret_/.test(key)) return true;
    try {
      return (
        JSON.parse(atob(key.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role === "service_role"
      );
    } catch {
      return false;
    }
  }
  async function connect(e) {
    e.preventDefault();
    const say = (t) => ($("c-msg").textContent = t);
    try {
      const c = $("c-code").value.trim()
        ? readCode($("c-code").value)
        : { url: $("c-url").value, key: $("c-key").value };
      const url = String(c.url || "")
          .trim()
          .replace(/\/+$/, ""),
        key = String(c.key || "").trim();
      if (!/^https:\/\/[\w.-]+$/.test(url))
        throw { message: "The project address should look like https://abcd.supabase.co" };
      if (!key) throw { message: "Paste the publishable key too." };
      if (isSecret(key))
        throw { message: "That is the secret key. Use the publishable one, and never share the secret key." };
      say("Connecting…");
      const r = await fetch(url + "/auth/v1/settings", { headers: { apikey: key } });
      if (!r.ok) throw { message: "The database refused that key. Check that you copied all of it." };
      localStorage.setItem("ss-cfg", JSON.stringify({ url, key }));
      localStorage.removeItem("ss-local");
      location.reload();
    } catch (err) {
      say(plain(err));
    }
  }
  let wired = false;
  function setup(note) {
    note?.("");
    if (!wired) {
      wired = true;
      $("c-form").addEventListener("submit", connect);
      $("c-skip").addEventListener("click", () => {
        if (configured) return form("in");
        localStorage.setItem("ss-local", "1");
        location.reload();
      });
    }
    $("c-skip").textContent = configured ? "Back" : "Use without sync";
    $("a-title").innerHTML = "Go <em>online</em>";
    $("a-form").hidden = true;
    $("c-form").hidden = false;
    document.body.classList.add("out");
    $("auth").hidden = false;
    scrollTo(0, 0);
  }

  /* ---------- account and team ---------- */
  const myName = () => user.user_metadata?.name || user.email.split("@")[0];
  function twice(btn, label, run) {
    btn.addEventListener("click", async () => {
      if (btn.dataset.sure) {
        btn.disabled = true;
        try {
          await run();
        } catch (e) {
          btn.textContent = plain(e);
        }
        btn.disabled = false;
        delete btn.dataset.sure;
        return;
      }
      btn.dataset.sure = 1;
      btn.textContent = "Tap again to confirm";
      setTimeout(() => {
        if (btn.dataset.sure) {
          delete btn.dataset.sure;
          btn.textContent = label;
        }
      }, 5000);
    });
  }
  async function clearSolo() {
    for (;;) {
      const files = need(await sb.storage.from("proof").list(user.id, { limit: 100 }));
      if (!files.length) break;
      need(await sb.storage.from("proof").remove(files.map((f) => user.id + "/" + f.name)));
    }
    need(await sb.from("docs").delete().eq("space", user.id).neq("kind", "roles"));
    location.reload();
  }
  function setupAccount() {
    $("acct").hidden = false;
    $("acct").addEventListener("click", () => $("d-acct").showModal());
    $("ac-who").textContent = myName() + ", " + user.email;
    $("ac-out").addEventListener("click", async () => {
      forget();
      await sb.auth.signOut({ scope: "local" });
      location.reload();
    });
    $("ac-code").addEventListener("click", async () => {
      const c = setupCode();
      try {
        await navigator.clipboard.writeText(c);
        $("ac-code").textContent = "Copied";
      } catch {
        $("ac-codet").textContent = c;
      }
    });
    twice($("ac-clear"), "Clear my solo board", clearSolo);

    $("teambox").hidden = false;
    $("tb-none").hidden = !!team;
    $("tb-in").hidden = !team;
    const run = (id, fn) =>
      $(id).addEventListener("submit", async (e) => {
        e.preventDefault();
        $("tb-msg").textContent = "One moment…";
        try {
          need(await fn());
          location.reload();
        } catch (err) {
          $("tb-msg").textContent = plain(err);
        }
      });
    run("tb-new", () => sb.rpc("create_team", { p_name: $("tb-name").value.trim(), p_me: myName() }));
    run("tb-join", () => sb.rpc("join_team", { p_code: $("tb-code").value.trim(), p_me: myName() }));
    if (team) {
      $("tb-title").textContent = team.name;
      $("tb-share").textContent = team.code;
      $("tb-copy").addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(team.code);
          $("tb-copy").textContent = "Copied";
        } catch {
          $("tb-copy").textContent = "Select the code to copy it";
        }
      });
      twice($("tb-leave"), "Leave team", async () => {
        need(await sb.rpc("leave_team"));
        location.reload();
      });
    }
  }

  return {
    configured,
    needsSetup: !configured && saved("ss-local") !== "1",
    setup,
    localMode() {
      $("acct").hidden = false;
      $("acct").textContent = "Go online";
      $("acct").addEventListener("click", () => setup());
    },
    notice: (mode) =>
      mode === "team" && configured && !team ? "Create or join a team first, in the Team tab." : "",
    async start(note) {
      sb = window.supabase.createClient(cfg.url, cfg.key);
      const recovering = /type=recovery/.test(location.hash);
      $("a-form").addEventListener("submit", submit);
      $("a-other").addEventListener("click", () => form(MODES[how].next));
      $("a-forgot").addEventListener("click", () => form("forgot"));
      $("a-db").addEventListener("click", () => setup());
      sb.auth.onAuthStateChange((e) => {
        if (e === "PASSWORD_RECOVERY") form("reset");
        // signed out in another tab
        if (e === "SIGNED_OUT" && user) {
          forget();
          location.reload();
        }
      });
      let data = { session: null };
      try {
        const got = await inTime(sb.auth.getSession(), 8000);
        data = got.data;
        if (!data.session && got.error) throw got.error;
      } catch {
        // No internet: carry on as the person who was signed in, showing their last board.
        try {
          const k = "sb-" + new URL(cfg.url).hostname.split(".")[0] + "-auth-token";
          const old = JSON.parse(localStorage.getItem(k));
          if (old?.user) data = { session: old };
        } catch {}
      }
      if (recovering && data.session) {
        note("");
        form("reset");
        return null;
      }
      if (!data.session) {
        note("");
        form(
          "in",
          /error_description=([^&]+)/.test(location.hash) ? "That link has expired. Ask for a new one." : "",
        );
        return null;
      }
      user = data.session.user;
      const teamKey = "ss-team-" + user.id;
      const askTeam = async () => {
        const r = await inTime(sb.from("teams").select("id,name,code").limit(1), 12000);
        if (r.error) throw r.error;
        const t = r.data[0] || null;
        try {
          localStorage.setItem(teamKey, JSON.stringify(t));
        } catch {}
        return t;
      };
      let known;
      try {
        known = localStorage.getItem(teamKey);
      } catch {}
      if (known) {
        // use what this device already knows, and check in the background
        team = JSON.parse(known);
        askTeam().then(
          (t) => t?.id !== team?.id && location.reload(),
          () => {},
        );
      } else {
        try {
          team = await askTeam();
        } catch (e) {
          team = null;
          if (/PGRST20|42P01/.test(e?.code || "")) {
            note("The database is empty. Run schema.sql in Supabase, then reopen the app.");
            return null;
          }
        }
      }
      setupAccount();
      return { uid: user.id, store: createStore() };
    },
  };
})();

if (
  "serviceWorker" in navigator &&
  location.protocol === "https:" &&
  !new URLSearchParams(location.search).has("demo") &&
  !/\.(example|androidplatform\.net)$/.test(location.hostname)
)
  navigator.serviceWorker.register("sw.js").catch(() => {});
