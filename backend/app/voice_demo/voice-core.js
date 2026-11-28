(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SafeguardVoice = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const TIMING = { ask: 10, countdown: 5, listening: 6, cooldown: 60, distressCooldown: 10, stopConfirm: 5 };

  const DISTRESS_WORDS = [
    "help", "help me", "bachao", "bacho", "bachaao", "madad", "madad karo",
    "save me", "somebody help", "please help", "leave me", "chhodo mujhe",
    "बचाओ", "बचाओ बचाओ", "मदद", "मदद करो", "छोड़ो मुझे",
  ];
  const SAFE_PHRASES = [
    "open calculator", "calculator kholo", "calculator khol do",
    "ओपन कैलकुलेटर", "कैलकुलेटर खोलो", "कैलकुलेटर खोल दो", "कैलकुलेटर खोलिए",
  ];
  const UNSAFE_PHRASES = [
    "open app store", "app store kholo", "app store khol do",
    "ओपन ऐप स्टोर", "ओपन एप स्टोर", "ऐप स्टोर खोलो", "एप स्टोर खोलो",
    "ऐप स्टोर खोल दो", "ऐप स्टोर खोलिए", "ओपन ऐप्प स्टोर",
  ];
  const COMMANDS = [
    ["stopProtecting", ["stop protecting", "stop protection", "stop", "suraksha band karo", "band karo", "सुरक्षा बंद करो", "बंद करो"]],
    ["status", ["status", "what s happening", "what is happening", "report", "how am i", "haal batao", "स्थिति बताओ", "हाल बताओ"]],
    ["dim", ["dim the screen", "darken the screen", "darken", "dim", "screen dim karo", "स्क्रीन धीमी करो"]],
    ["brighten", ["brighten the screen", "brighten", "undim", "screen tez karo", "स्क्रीन तेज़ करो"]],
    ["callEmergency", ["call 112", "call one one two", "call one twelve", "call emergency", "emergency call", "112 call karo", "police ko bulao", "पुलिस को बुलाओ", "112 पर कॉल करो"]],
  ];
  const NO_WORDS = ["no", "nope", "nah", "cancel", "not", "nahi", "nahin", "नहीं", "मत", "रुको"];
  const YES_WORDS = ["yes", "yeah", "yep", "yup", "confirm", "affirmative", "haan", "han", "ji", "haanji", "हाँ", "हां", "जी", "ठीक"];

  function normalised(text) {
    return text.toLowerCase().normalize("NFD")
      .replace(/[़‌‍]/g, "")
      .replace(/ँ/g, "ं")
      .normalize("NFC");
  }

  function words(text) {
    return normalised(text).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
  }

  function fuzzyKey(word) {
    if (!/^[\x00-\x7F]*$/.test(word)) return word;
    let s = word;
    for (const [from, to] of [
      ["chh", "ch"], ["ph", "f"], ["sh", "s"], ["w", "v"], ["z", "j"], ["q", "k"],
      ["aa", "a"], ["ee", "i"], ["ii", "i"], ["oo", "u"], ["uu", "u"], ["ai", "e"],
      ["au", "o"], ["ei", "e"], ["iy", "i"], ["ay", "a"],
    ]) s = s.split(from).join(to);
    let folded = "";
    for (const ch of s) if (folded[folded.length - 1] !== ch) folded += ch;
    while (folded.length > 4 && "aeiouh".includes(folded[folded.length - 1])) folded = folded.slice(0, -1);
    return folded;
  }

  function editDistanceAtMostOne(a, b) {
    let i = 0, j = 0, edits = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++edits > 1) return false;
      if (a.length === b.length) { i++; j++; }
      else if (a.length > b.length) i++;
      else j++;
    }
    return edits + (a.length - i) + (b.length - j) <= 1;
  }

  function keysEqual(a, b) {
    if (a === b) return true;
    if (a.length < 6 || b.length < 6 || Math.abs(a.length - b.length) > 1 || !/^[\x00-\x7F]*$/.test(a)) return false;
    return editDistanceAtMostOne(a, b);
  }

  function containsPhrase(haystack, needle, same) {
    if (!needle.length || haystack.length < needle.length) return false;
    for (let start = 0; start <= haystack.length - needle.length; start++) {
      if (needle.every((w, k) => same(haystack[start + k], w))) return true;
    }
    return false;
  }

  const exact = (a, b) => a === b;

  function matchDistress(text) {
    const keys = words(text).map(fuzzyKey);
    return DISTRESS_WORDS.find((p) => containsPhrase(keys, words(p).map(fuzzyKey), keysEqual)) || null;
  }

  function matchCode(text) {
    const heard = words(text);
    const found = (list) => list.some((p) => containsPhrase(heard, words(p), exact));
    if (found(UNSAFE_PHRASES)) return "unsafe";
    if (found(SAFE_PHRASES)) return "safe";
    return null;
  }

  function parseCommand(text) {
    const all = words(text);
    let rest;
    if (all[0] === "safeguard" || all[0] === "सेफगार्ड") rest = all.slice(1);
    else if (["safe", "save", "सेफ"].includes(all[0]) && ["guard", "गार्ड"].includes(all[1])) rest = all.slice(2);
    else return null;
    const hit = COMMANDS.find(([, phrases]) => phrases.some((p) => containsPhrase(rest, words(p), exact)));
    return hit ? hit[0] : null;
  }

  class Session {
    constructor(emit) {
      this.emit = emit || function () {};
      this.state = "idle";
      this.cause = null;
      this.deadline = null;
      this.cooldownUntil = null;
      this.distressIgnoredUntil = -Infinity;
      this.stopPendingUntil = null;
      this.utteranceHandled = false;
    }

    set_(state, deadline) {
      this.state = state;
      this.deadline = deadline === undefined ? null : deadline;
      this.emit("state", state);
    }

    start() {
      if (this.state !== "idle") return;
      this.cause = null;
      this.distressIgnoredUntil = -Infinity;
      this.set_("monitoring");
    }

    stop() {
      this.stopPendingUntil = null;
      this.set_("idle");
    }

    sense(now) {
      if (this.state === "monitoring") this.set_("listening", now + TIMING.listening);
    }

    ask_() {
      this.set_("asking");
      this.emit("speak", "Are you safe?");
    }

    askStarted(now) {
      if (this.state === "asking" && this.deadline === null) this.deadline = now + TIMING.ask;
    }

    sos_(cause) {
      this.cause = cause;
      this.set_("unsafe");
    }

    safe_(now) {
      this.cooldownUntil = now + TIMING.cooldown;
      this.set_("safe");
    }

    distress(now) {
      if (now < this.distressIgnoredUntil) return false;
      if (["monitoring", "listening", "asking", "safe"].includes(this.state)) {
        this.set_("countdown", now + TIMING.countdown);
        return true;
      }
      return false;
    }

    reply(kind, now) {
      if (kind === "unsafe") {
        if (["monitoring", "listening", "asking", "safe", "countdown"].includes(this.state)) this.sos_("code phrase");
      } else if (kind === "safe") {
        if (this.state === "asking" || this.state === "unsafe") this.safe_(now);
        else if (this.state === "countdown") this.cancel_(now);
      } else if (kind === "tap") {
        if (this.state === "listening") this.ask_();
        else if (this.state === "asking") this.safe_(now);
        else if (this.state === "countdown") this.cancel_(now);
      }
    }

    cancel_(now) {
      this.distressIgnoredUntil = now + TIMING.distressCooldown;
      this.set_("monitoring");
    }

    endSos(now) {
      if (this.state === "unsafe") this.safe_(now);
    }

    tick(now) {
      if (this.state === "listening" && now >= this.deadline) this.ask_();
      else if (this.state === "asking" && this.deadline !== null && now >= this.deadline) this.sos_("no reply");
      else if (this.state === "countdown" && now >= this.deadline) this.sos_("distress word");
      else if (this.state === "safe" && now >= this.cooldownUntil) this.set_("monitoring");
    }

    command_(name, now) {
      if (name === "stopProtecting") {
        if (this.state === "idle") return this.emit("note", "Not protecting");
        this.stopPendingUntil = now + TIMING.stopConfirm;
        this.emit("speak", "Stop protecting? Say yes to confirm.");
      } else if (name === "status") {
        this.emit("speak", this.state === "idle" ? "Not protecting." : "Protecting. Voice triggers are on.");
      } else if (name === "dim") {
        if (this.state === "idle") return this.emit("note", "Start protecting first");
        this.emit("dim", true);
        this.emit("speak", "Screen dimmed");
      } else if (name === "brighten") {
        this.emit("dim", false);
        this.emit("speak", "Screen bright");
      } else if (name === "callEmergency") {
        this.emit("speak", "Calling 112");
        this.emit("note", "The iPhone app opens the 112 call here. This demo never places a call.");
      }
    }

    // speaking: the demo's own voice is playing, so distress words and commands are ignored.
    hear(text, now, options) {
      const final = !options || options.final !== false;
      const speaking = Boolean(options && options.speaking);
      const handled = this.utteranceHandled;
      if (final) this.utteranceHandled = false;
      if (handled) return { rule: "already handled" };

      const result = this.interpret_(text, now, final, speaking);
      if (!final && result.rule !== "none") this.utteranceHandled = true;
      return result;
    }

    interpret_(text, now, final, speaking) {
      const code = matchCode(text);
      if (code && this.state !== "idle") {
        this.reply(code, now);
        return { rule: code === "safe" ? "safe code phrase" : "danger code phrase" };
      }
      if (speaking) return { rule: "none" };
      if (final && this.stopPendingUntil !== null && now <= this.stopPendingUntil && !parseCommand(text)) {
        const heard = words(text);
        if (heard.some((w) => NO_WORDS.includes(w))) {
          this.stopPendingUntil = null;
          this.emit("note", "Still protecting");
          return { rule: "stop declined" };
        }
        if (heard.some((w) => YES_WORDS.includes(w))) {
          this.stop();
          this.emit("note", "Protection stopped");
          return { rule: "stop confirmed" };
        }
      }
      const command = parseCommand(text);
      if (command) {
        if (!final || this.state === "listening") return { rule: "none" };
        this.command_(command, now);
        return { rule: "voice command" };
      }
      const word = matchDistress(text);
      if (word) {
        if (this.state === "idle") this.start();
        if (this.distress(now)) return { rule: "distress word", word };
      }
      return { rule: "none" };
    }
  }

  return {
    TIMING, DISTRESS_WORDS, SAFE_PHRASES, UNSAFE_PHRASES, COMMANDS,
    words, fuzzyKey, matchDistress, matchCode, parseCommand, Session,
  };
});
