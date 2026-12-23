/* Sample boards for the public demo, opened with index.html?demo.
   Everything stays in the visitor's own browser, apart from any real board saved there. */
window.SlayerDemo = (() => {
  const PREFIX = "sprint-slayer-demo/",
    DAY = 864e5,
    now = Date.now();
  const ymd = (days) => {
    const d = new Date(now + days * DAY),
      two = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  };
  const put = (path, data) => localStorage.setItem(PREFIX + path, JSON.stringify(data));

  function board(at, { sprints, tasks, logs = [], members = [] }) {
    sprints.forEach((s, i) => {
      const { from, to, ...rest } = s;
      put(`${at}/sprints/s${i}`, {
        ...rest,
        start: ymd(from),
        end: ymd(to),
        ...(s.open ? {} : { closed: now + to * DAY }),
      });
    });
    // [title, points, priority, status, sprint number, days until due or since done, note, member]
    tasks.forEach(([title, points, prio, status, sprint, days, text, who], i) => {
      const done = status === "done";
      put(`${at}/tasks/t${i}`, {
        title,
        points,
        prio,
        status,
        sprint: sprint === null ? null : "s" + sprint,
        created: now - 25 * DAY + i,
        ...(who ? { who } : {}),
        ...(done ? { doneAt: now - days * DAY, proof: text } : { notes: text, due: ymd(days) }),
      });
    });
    logs.forEach(([days, y, t, b, who = ""], i) =>
      put(`${at}/logs/l${i}`, { date: ymd(-days), who, y, t, b }),
    );
    members.forEach(([id, name]) => put(`${at}/members/${id}`, { name }));
  }

  function fill() {
    board("data/users/me/solo", {
      sprints: [
        {
          goal: "Agree on the idea",
          boss: 0,
          from: -22,
          to: -15,
          open: false,
          done: 11,
          total: 11,
          well: "Short tasks were easy to finish.",
          bad: "I started late.",
          change: "Start with the hardest task",
        },
        { goal: "Have a working demo to show the class", boss: 1, from: -4, to: 3, open: true },
      ],
      tasks: [
        ["Pick a topic", 3, 2, "done", 0, 20, "Topic approved by the adviser."],
        ["Interview three users", 5, 3, "done", 0, 18, "Notes from all three interviews saved."],
        ["Write the problem statement", 3, 2, "done", 0, 16, "One page, reviewed."],
        ["Draw the wireframes", 5, 2, "done", 1, 3, "Five screens drawn."],
        ["Design the board", 5, 2, "done", 1, 2, "Final layout saved in the design folder."],
        ["Set up the project", 3, 2, "done", 1, 1, "It opens on both computers."],
        ["Fix slow loading", 5, 3, "doing", 1, 1, "Show the last board first, then update it."],
        ["Test on two phones", 3, 3, "todo", 1, 2, "Check the board, details and photo proof on both."],
        ["Write the user guide", 3, 2, "todo", 1, 3, "Cover sign-in, tasks and sprints. Keep it to one page."],
        ["Record a demo video", 3, 2, "backlog", null, 7, "Two minutes. Show a full sprint."],
        ["Ask five people to try it", 5, 2, "backlog", null, 9, "Write down where they get stuck."],
        ["Add a welcome screen", 2, 1, "backlog", null, 12, "One sentence and one button."],
      ],
      logs: [
        [2, "Drew the wireframes", "Design the board", ""],
        [1, "Finished the board design", "Set up the project", "Waiting for the logo"],
      ],
    });
    board("team/main", {
      members: [
        ["m1", "Ana"],
        ["m2", "Ben"],
        ["m3", "Carla"],
      ],
      sprints: [{ goal: "Open the school fair booth", boss: 3, from: -2, to: 5, open: true }],
      tasks: [
        ["Reserve the booth", 2, 3, "done", 0, 1, "Booth 12 confirmed.", "m1"],
        ["Design the poster", 3, 2, "doing", 0, 1, "A3, with the logo and the time.", "m2"],
        ["Buy supplies", 3, 2, "todo", 0, 3, "Tape, markers and tablecloth.", "m3"],
        ["Plan who is there each hour", 2, 2, "todo", 0, 4, "Two people at a time.", "m1"],
        ["Print the flyers", 1, 1, "backlog", null, 6, "50 copies.", "m2"],
      ],
      logs: [[1, "Reserved the booth", "Plan the hours", "", "m1"]],
    });
  }

  function clear() {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => localStorage.removeItem(k));
  }

  return {
    prefix: PREFIX,
    note: "Live demo with sample tasks. Try anything: your changes stay in this browser only.",
    start() {
      try {
        if (!localStorage.getItem(PREFIX + "ready")) {
          clear();
          fill();
          localStorage.setItem(PREFIX + "ready", "1");
        }
      } catch {}
      const b = document.getElementById("acct");
      b.hidden = false;
      b.textContent = "Reset demo";
      b.addEventListener("click", () => {
        clear();
        location.reload();
      });
    },
  };
})();
