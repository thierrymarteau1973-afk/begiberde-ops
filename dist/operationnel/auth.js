/**
 * BegiBerde — Authentification, Double Édition, Charte Éthique (7 articles) et Sessions isolées
 * - Inscription simple (double saisie e-mail, double saisie mot de passe, question secrète, case forces de l'ordre, acceptation bloquante de la Charte)
 * - Validation institutionnelle stricte : @gendarmerie.interieur.gouv.fr / @interieur.gouv.fr
 * - Exemption administrateur / Modérateur : thierry.marteau.1973@gmail.com (+ auto-ouverture depuis le bureau Windows)
 * - Hachage SHA-256 via Web Crypto API (avec repli SHA-256 JS pur si contexte non-HTTPS)
 * - Synchronisation multi-appareils : Export / Import JSON des préférences et favoris
 */

window.BegiAuth = (() => {
  const USERS_KEY = "begiberde_users_v1";
  const SESSION_KEY = "begiberde_active_session_v1";
  const PREFS_PREFIX = "begiberde_prefs_";

  const CHARTER_ARTICLES = [
    {
      num: "Article 1 — Vocation d'intérêt général",
      text: "BegiBerde est une plateforme de veille environnementale, réglementaire et anticipative en sources ouvertes dédiée à l'information objective, la protection de la biodiversité, la prévention des risques et la réactivité des secours."
    },
    {
      num: "Article 2 — Condamnation de toute violence et de tout sabotage",
      text: "L'utilisation de BegiBerde implique la condamnation ferme de toute violence envers les personnes, les animaux ou les biens, ainsi que de tout acte de dégradation, de sabotage ou d'écoterrorisme."
    },
    {
      num: "Article 3 — Protection absolue des forces de l'ordre et des secours",
      text: "La sécurité des gendarmes, policiers, sapeurs-pompiers, SAMU et de la sécurité civile est non négociable. Il est formellement interdit d'utiliser BegiBerde, ses boutons d'alerte, ses dossiers, ses notes ou ses canaux de partage pour signaler, localiser ou diffuser en temps réel la position, les déplacements, les effectifs ou les dispositifs des forces de l'ordre ou des secours, ou pour entraver une opération."
    },
    {
      num: "Article 4 — Niveaux d'accès différenciés (Citoyen / Forces de l'ordre)",
      text: "BegiBerde sépare strictement l'édition Citoyen (ouverte à tous, sans module tactique ni suivi des sabotages) de l'édition Opérationnelle (réservée aux membres de la Gendarmerie nationale @gendarmerie.interieur.gouv.fr, de la Police nationale @interieur.gouv.fr et au modérateur habilité). Le lien d'accès à l'édition Opérationnelle est strictement personnel et ne doit en aucun cas être transféré à un tiers non habilité."
    },
    {
      num: "Article 5 — Détection des langages codés et intrusions malveillantes",
      text: "Tout utilisateur est informé que la plateforme intègre un mécanisme automatisé de détection d'anomalies lexicales et de dissonances sémantiques afin d'empêcher tout contournement par langage codé, périphrase ou obfuscation. En cas d'alerte, une procédure de levée de doute et de reformulation en clair est exigée."
    },
    {
      num: "Article 6 — Usage exclusif des boutons d'alerte et intégrité des sources",
      text: "Les boutons d'alerte sont réservés au contact direct avec les services officiels de secours, d'État, de protection animale et vétérinaires. Les rapports exportés respectent la mention écoresponsable limitant l'impression à l'absolue nécessité."
    },
    {
      num: "Article 7 — Sanctions et blocage",
      text: "Tout contournement ou refus de levée de doute entraîne le blocage immédiat de la saisie ou de la fonctionnalité concernée et, en cas de récidive ou d'intrusion malveillante avérée, la désactivation du compte sur le poste."
    }
  ];

  const PRESET_QUESTIONS = [
    "Quel est le nom de votre rivière, montagne ou forêt préférée ?",
    "Dans quelle commune avez-vous effectué votre première école ?",
    "Quel est le prénom de votre premier animal de compagnie ?",
    "Quel est le nom de jeune fille de votre mère ?",
    "Question personnalisée..."
  ];

  let currentUser = null;

  function getConfig() {
    return window.BEGIBERDE_CONFIG || {
      edition: "citoyen",
      moderatorEmail: "thierry.marteau.1973@gmail.com",
      authorizedDomains: ["@gendarmerie.interieur.gouv.fr", "@interieur.gouv.fr"],
      urls: { citoyen: location.href, operationnel: location.href }
    };
  }

  // SHA-256 via Web Crypto API avec fallback JS pur (pour ouverture file:// hors HTTPS)
  async function sha256(message) {
    const data = new TextEncoder().encode(message);
    if (window.crypto && window.crypto.subtle) {
      const hashBuffer = await window.crypto.subtle.digest("SHA-256", data);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
    }
    return fallbackSha256(message);
  }

  function fallbackSha256(ascii) {
    function rightRotate(value, amount) {
      return (value >>> amount) | (value << (32 - amount));
    }
    const mathPow = Math.pow;
    const maxWord = mathPow(2, 32);
    let result = "";
    const words = [];
    const asciiBitLength = ascii.length * 8;
    const hash = [];
    const k = [];
    let primeCounter = 0;
    const isComposite = {};
    for (let candidate = 2; primeCounter < 64; candidate++) {
      if (!isComposite[candidate]) {
        for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
        hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
        k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
      }
    }
    ascii += "\x80";
    while ((ascii.length % 64) - 56) ascii += "\x00";
    for (let i = 0; i < ascii.length; i++) {
      const j = ascii.charCodeAt(i);
      words[i >> 2] |= j << (((3 - i) % 4) * 8);
    }
    words[words.length] = (asciiBitLength / maxWord) | 0;
    words[words.length] = asciiBitLength;
    for (let j = 0; j < words.length;) {
      const w = words.slice(j, (j += 16));
      const oldHash = hash.slice(0);
      for (let i = 0; i < 64; i++) {
        const w15 = w[i - 15], w2 = w[i - 2];
        const a = hash[0], e = hash[4];
        const temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
          ((e & hash[5]) ^ (~e & hash[6])) + k[i] +
          (w[i] = i < 16 ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
        const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
        hash.unshift((temp1 + temp2) | 0);
        hash[4] = (hash[4] + temp1) | 0;
        hash.pop();
      }
      for (let i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
    }
    for (let i = 0; i < 8; i++) {
      for (let j = 3; j + 1; j--) {
        const b = (hash[i] >> (j * 8)) & 255;
        result += (b < 16 ? "0" : "") + b.toString(16);
      }
    }
    return result;
  }

  function loadUsers() {
    try {
      return JSON.parse(localStorage.getItem(USERS_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }

  function isInstitutionalEmail(email) {
    const lower = (email || "").trim().toLowerCase();
    return getConfig().authorizedDomains.some((dom) => lower.endsWith(dom) && lower.length > dom.length + 1);
  }

  function isModeratorEmail(email) {
    return (email || "").trim().toLowerCase() === getConfig().moderatorEmail.toLowerCase();
  }

  function effectiveEditionForUser(user) {
    const siteEdition = getConfig().edition;
    if (siteEdition === "citoyen") {
      // Sur le déploiement public Citoyen, les modules tactiques sont strictement inactifs
      return "citoyen";
    }
    if (user && (user.isModerator || user.role === "operationnel")) {
      return "operationnel";
    }
    return "citoyen";
  }

  function isOwnerDesktopLaunch() {
    const params = new URLSearchParams(window.location.search);
    return params.get("owner_desktop") === "1" || localStorage.getItem("begiberde_owner_desktop") === "1";
  }

  function createModeratorSession() {
    const cfg = getConfig();
    return {
      email: cfg.moderatorEmail,
      role: "operationnel",
      isModerator: true,
      edition: effectiveEditionForUser({ isModerator: true, role: "operationnel" }),
      charterAcceptedAt: new Date().toISOString(),
      desktopAuto: isOwnerDesktopLaunch()
    };
  }

  function initSession() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("owner_desktop") === "1") {
      localStorage.setItem("begiberde_owner_desktop", "1");
    }

    // Exemption automatique sur le bureau du créateur
    if (isOwnerDesktopLaunch() && !sessionStorage.getItem("begiberde_logged_out_explicit")) {
      currentUser = createModeratorSession();
      localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
      return currentUser;
    }

    try {
      const saved = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
      if (saved && saved.email) {
        const users = loadUsers();
        if (!saved.isModerator && users[saved.email]?.locked) {
          localStorage.removeItem(SESSION_KEY);
          return null;
        }
        saved.edition = effectiveEditionForUser(saved);
        currentUser = saved;
        return currentUser;
      }
    } catch {
      // ignore
    }
    return null;
  }

  function generateLightAccessCode(email) {
    const seed = email.toLowerCase() + "-BG-OPS";
    let h = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      h ^= seed.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return "BG-" + Math.abs(h).toString(36).toUpperCase().slice(0, 6);
  }

  function lockUserAccount(email, reason) {
    const lower = (email || "").toLowerCase();
    const users = loadUsers();
    if (users[lower]) {
      users[lower].locked = true;
      users[lower].lockReason = reason;
      saveUsers(users);
    }
    logout(true);
    alert("Votre compte local a été désactivé conformément à l'Article 7 de la Charte BegiBerde : " + reason);
  }

  function logout(explicit = true) {
    currentUser = null;
    localStorage.removeItem(SESSION_KEY);
    if (explicit) {
      sessionStorage.setItem("begiberde_logged_out_explicit", "1");
    }
    renderAuthOverlay();
  }

  function getCurrentUser() {
    return currentUser;
  }

  function getUserPrefsKey() {
    return PREFS_PREFIX + ((currentUser && currentUser.email) || "guest").toLowerCase();
  }

  function getUserPrefs() {
    try {
      return JSON.parse(localStorage.getItem(getUserPrefsKey()) || '{"favorites":[],"bccLists":[],"notes":[]}');
    } catch {
      return { favorites: [], bccLists: [], notes: [] };
    }
  }

  function saveUserPrefs(prefs) {
    localStorage.setItem(getUserPrefsKey(), JSON.stringify(prefs));
  }

  function exportUserPrefsJson() {
    const payload = {
      app: "BegiBerde",
      exported_at: new Date().toISOString(),
      email: currentUser?.email || "",
      edition: currentUser?.edition || "citoyen",
      prefs: getUserPrefs(),
      dossiers: window.BegiDossiers ? window.BegiDossiers.getAllDossiers() : []
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `begiberde_sync_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  function importUserPrefsJson(file, onDone) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        if (data.app !== "BegiBerde" || !data.prefs) {
          throw new Error("Fichier de synchronisation BegiBerde invalide.");
        }
        saveUserPrefs(data.prefs);
        if (Array.isArray(data.dossiers) && window.BegiDossiers) {
          window.BegiDossiers.importDossiers(data.dossiers);
        }
        if (window.BegiUI?.toast) {
          window.BegiUI.toast("Préférences, favoris et dossiers synchronisés avec succès.", "success");
        }
        if (onDone) onDone();
      } catch (err) {
        if (window.BegiUI?.toast) {
          window.BegiUI.toast("Erreur d'importation : " + err.message, "danger");
        }
      }
    };
    reader.readAsText(file);
  }

  function openCharterModal() {
    const existing = document.getElementById("charterModal");
    if (existing) existing.remove();
    const modal = document.createElement("div");
    modal.id = "charterModal";
    modal.className = "modal-backdrop open";
    modal.innerHTML = `
      <div class="modal-card" style="max-width:740px;">
        <div class="modal-header">
          <div>
            <span class="badge badge-cyan">CONFORMITÉ & ÉTHIQUE</span>
            <h2>Charte éthique et de sécurité de BegiBerde</h2>
          </div>
          <button type="button" class="btn-icon" id="closeCharterBtn" aria-label="Fermer">✕</button>
        </div>
        <div class="modal-body charter-body">
          ${CHARTER_ARTICLES.map((a) => `
            <article class="charter-article">
              <h4>${a.num}</h4>
              <p>${a.text}</p>
            </article>
          `).join("")}
        </div>
        <div class="modal-footer">
          <button type="button" class="btn btn-primary" id="okCharterBtn">J'ai pris connaissance de la Charte</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    const close = () => modal.remove();
    modal.querySelector("#closeCharterBtn").addEventListener("click", close);
    modal.querySelector("#okCharterBtn").addEventListener("click", close);
    modal.addEventListener("click", (e) => { if (e.target === modal) close(); });
  }

  function renderAuthOverlay(onAuthenticated) {
    const overlay = document.getElementById("authOverlay");
    if (!overlay) return;
    const cfg = getConfig();
    overlay.hidden = false;
    overlay.innerHTML = `
      <button type="button" id="authA11ySpeakerBtn" class="btn-a11y-speaker auth-a11y-speaker" aria-label="Lire les instructions de connexion à voix haute" title="Accessibilité : lecture vocale">🔊</button>
      <div class="auth-card">
        <div class="auth-brand">
          <img src="assets/icon.svg" alt="Logo BegiBerde" class="auth-logo">
          <div>
            <h1>BegiBerde</h1>
            <p class="muted">Veille écologique, réglementaire et anticipative en sources ouvertes</p>
            <span class="badge ${cfg.edition === "operationnel" ? "badge-danger" : "badge-emerald"}">
              ${cfg.edition === "operationnel" ? "Déploiement Édition Opérationnelle" : "Déploiement Édition Citoyen"}
            </span>
          </div>
        </div>

        <div class="alert-box alert-info small" style="margin-bottom:12px;">
          🤖 <strong>Information IA locale (Ollama / Llama 3) :</strong> L'usage complet de BegiBerde pour la rédaction automatique des <strong>rapports</strong> et des <strong>newsletters</strong> nécessite l'installation locale d'<strong>Ollama</strong> avec le modèle <strong>Llama 3</strong> (poids sur le disque dur : <strong>≈ 5,5 à 6 Go au total</strong>, dont <strong>4,7 Go</strong> pour Llama 3 et ≈ 0,8 Go pour Ollama). Sans Ollama, toutes les fonctionnalités de <strong>veille, cartographie, alertes et archives</strong> restent pleinement opérationnelles.<br>
          <span class="muted">(Ollama Llama 3 est une intelligence artificielle qui fonctionne en local sur votre ordinateur et qui n'alimente aucun serveur.)</span>
        </div>

        <div class="auth-tabs" role="tablist">
          <button type="button" class="auth-tab active" data-auth-mode="login">Connexion</button>
          <button type="button" class="auth-tab" data-auth-mode="register">Inscription</button>
          <button type="button" class="auth-tab" data-auth-mode="recover">Mot de passe oublié ?</button>
        </div>

        <div id="authFeedback" class="alert-box" hidden></div>

        <!-- CONNEXION -->
        <form id="loginForm" class="auth-form">
          <div class="form-group">
            <label for="loginEmail">Adresse e-mail</label>
            <input type="email" id="loginEmail" required autocomplete="email" placeholder="prenom.nom@exemple.fr">
          </div>
          <div class="form-group">
            <label for="loginPassword">Mot de passe</label>
            <input type="password" id="loginPassword" autocomplete="current-password" placeholder="••••••••">
            <small class="muted">${cfg.edition === "operationnel" ? "Accès réservé aux comptes habilités et au modérateur." : "Connectez-vous ou créez un compte gratuit dans l'onglet Inscription."}</small>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Accéder à BegiBerde</button>
        </form>

        <!-- INSCRIPTION -->
        <form id="registerForm" class="auth-form" hidden>
          <div class="form-row">
            <div class="form-group">
              <label for="regEmail1">1. Adresse e-mail</label>
              <input type="email" id="regEmail1" required placeholder="nom@domaine.fr">
            </div>
            <div class="form-group">
              <label for="regEmail2">Confirmation e-mail</label>
              <input type="email" id="regEmail2" required placeholder="Ressaisir l'e-mail">
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label for="regPass1">2. Mot de passe (8 car. min.)</label>
              <input type="password" id="regPass1" required minlength="8">
            </div>
            <div class="form-group">
              <label for="regPass2">Confirmation mot de passe</label>
              <input type="password" id="regPass2" required minlength="8">
            </div>
          </div>

          <div class="form-group">
            <label for="regQuestionSelect">3. Question secrète</label>
            <select id="regQuestionSelect">
              ${PRESET_QUESTIONS.map((q) => `<option value="${q}">${q}</option>`).join("")}
            </select>
          </div>
          <div class="form-group" id="regCustomQuestionGroup" hidden>
            <label for="regCustomQuestion">Question secrète personnalisée</label>
            <input type="text" id="regCustomQuestion" placeholder="Saisissez votre question personnelle">
          </div>
          <div class="form-group">
            <label for="regAnswer">Réponse secrète associée</label>
            <input type="text" id="regAnswer" required placeholder="Votre réponse (stockée hachée SHA-256)">
          </div>

          <div class="form-check-box">
            <label class="checkbox-label">
              <input type="checkbox" id="regLawEnforcement">
              <span><strong>4. Je fais partie des forces de l'ordre</strong> (Gendarmerie nationale <code>@gendarmerie.interieur.gouv.fr</code> / Police nationale <code>@interieur.gouv.fr</code>)</span>
            </label>
            <small class="muted" id="regProfileHint">Sans cette case, vous accédez directement à l'édition Citoyen (publique).</small>
          </div>

          <div class="form-check-box" style="border-color:rgba(56,189,248,0.45);">
            <div class="small">
              🤖 <strong>Prérequis optionnel pour les rapports et newsletters rédigés par IA :</strong><br>
              L'usage complet (rédaction automatique de rapports et newsletters) nécessite l'installation d'<strong>Ollama + Llama 3</strong> sur votre ordinateur — <strong>espace disque requis : ≈ 5,5 à 6 Go</strong> (<strong>4,7 Go</strong> pour le modèle Llama 3 + ≈ 0,8 Go pour Ollama).<br>
              <span class="muted">(Ollama Llama 3 est une intelligence artificielle qui fonctionne en local sur votre ordinateur et qui n'alimente aucun serveur.)</span><br>
              <span class="muted">Si vous n'installez pas Ollama, vous conservez intégralement la veille OSINT, la cartographie interactive, les filtres et les archives.</span>
            </div>
          </div>

          <div class="form-check-box charter-check">
            <label class="checkbox-label">
              <input type="checkbox" id="regCharterAccept" required>
              <span><strong>5. J'ai lu et j'accepte intégralement la Charte éthique et de sécurité de BegiBerde</strong></span>
            </label>
            <button type="button" id="openCharterLink" class="btn-link">Consulter la Charte complète (7 articles)</button>
          </div>

          <button type="submit" class="btn btn-emerald btn-block">Créer mon compte</button>
        </form>

        <!-- RECUPERATION -->
        <form id="recoverForm" class="auth-form" hidden>
          <div class="form-group">
            <label for="recEmail">Adresse e-mail du compte</label>
            <input type="email" id="recEmail" required>
            <button type="button" id="recLoadQuestionBtn" class="btn btn-secondary btn-sm" style="margin-top:6px;">Afficher ma question secrète</button>
          </div>
          <div id="recQuestionDisplay" class="alert-box alert-info" hidden></div>
          <div class="form-group">
            <label for="recAnswer">Réponse à la question secrète</label>
            <input type="text" id="recAnswer" required>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label for="recPass1">Nouveau mot de passe</label>
              <input type="password" id="recPass1" required minlength="8">
            </div>
            <div class="form-group">
              <label for="recPass2">Confirmer le mot de passe</label>
              <input type="password" id="recPass2" required minlength="8">
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Réinitialiser le mot de passe</button>
        </form>
      </div>
    `;

    const feedback = overlay.querySelector("#authFeedback");
    overlay.querySelector("#authA11ySpeakerBtn")?.addEventListener("click", () => {
      if (!("speechSynthesis" in window)) return;
      if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
        return;
      }
      const msg = new SpeechSynthesisUtterance(
        `Bienvenue sur BegiBerde, ${cfg.edition === "operationnel" ? "Édition Opérationnelle" : "Édition Citoyen"}. ` +
        `Connectez-vous avec votre adresse e-mail et votre mot de passe, ou cliquez sur Inscription pour créer un compte et accepter la Charte éthique.`
      );
      msg.lang = "fr-FR";
      msg.volume = 0.65;
      msg.rate = 0.98;
      window.speechSynthesis.resume();
      window.speechSynthesis.speak(msg);
    });
    function showFeedback(msg, type = "danger") {
      feedback.className = `alert-box alert-${type}`;
      feedback.innerHTML = msg;
      feedback.hidden = false;
    }

    const tabs = overlay.querySelectorAll(".auth-tab");
    const forms = {
      login: overlay.querySelector("#loginForm"),
      register: overlay.querySelector("#registerForm"),
      recover: overlay.querySelector("#recoverForm")
    };
    tabs.forEach((btn) => {
      btn.addEventListener("click", () => {
        tabs.forEach((t) => t.classList.remove("active"));
        btn.classList.add("active");
        const mode = btn.dataset.authMode;
        Object.entries(forms).forEach(([k, f]) => { f.hidden = k !== mode; });
        feedback.hidden = true;
      });
    });

    const qSel = overlay.querySelector("#regQuestionSelect");
    const customGroup = overlay.querySelector("#regCustomQuestionGroup");
    qSel.addEventListener("change", () => {
      customGroup.hidden = qSel.value !== "Question personnalisée...";
    });

    overlay.querySelector("#openCharterLink").addEventListener("click", openCharterModal);

    // CONNEXION
    forms.login.addEventListener("submit", async (e) => {
      e.preventDefault();
      feedback.hidden = true;
      const email = overlay.querySelector("#loginEmail").value.trim().toLowerCase();
      const pass = overlay.querySelector("#loginPassword").value;

      // Exemption Modérateur
      if (isModeratorEmail(email)) {
        sessionStorage.removeItem("begiberde_logged_out_explicit");
        currentUser = createModeratorSession();
        localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
        overlay.hidden = true;
        if (onAuthenticated) onAuthenticated(currentUser);
        else if (window.BegiApp?.onAuthReady) window.BegiApp.onAuthReady(currentUser);
        return;
      }

      const users = loadUsers();
      const rec = users[email];
      if (!rec) {
        showFeedback("Aucun compte trouvé pour cette adresse e-mail sur ce poste. Créez un compte dans l'onglet Inscription.");
        return;
      }
      if (rec.locked) {
        showFeedback("Ce compte a été désactivé sur ce poste suite à un manquement à la Charte (Article 7).");
        return;
      }
      const passHash = await sha256(email + ":" + pass);
      if (passHash !== rec.passwordHash) {
        showFeedback("Mot de passe incorrect.");
        return;
      }

      sessionStorage.removeItem("begiberde_logged_out_explicit");
      currentUser = {
        email,
        role: rec.role,
        isModerator: false,
        edition: effectiveEditionForUser(rec),
        charterAcceptedAt: rec.charterAcceptedAt
      };
      localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
      overlay.hidden = true;
      if (onAuthenticated) onAuthenticated(currentUser);
      else if (window.BegiApp?.onAuthReady) window.BegiApp.onAuthReady(currentUser);
    });

    // INSCRIPTION
    forms.register.addEventListener("submit", async (e) => {
      e.preventDefault();
      feedback.hidden = true;
      const e1 = overlay.querySelector("#regEmail1").value.trim().toLowerCase();
      const e2 = overlay.querySelector("#regEmail2").value.trim().toLowerCase();
      const p1 = overlay.querySelector("#regPass1").value;
      const p2 = overlay.querySelector("#regPass2").value;
      const isFdo = overlay.querySelector("#regLawEnforcement").checked;
      const accepted = overlay.querySelector("#regCharterAccept").checked;
      const qChoice = qSel.value;
      const question = qChoice === "Question personnalisée..."
        ? overlay.querySelector("#regCustomQuestion").value.trim()
        : qChoice;
      const answer = overlay.querySelector("#regAnswer").value.trim().toLowerCase();

      if (e1 !== e2) return showFeedback("Les deux adresses e-mail ne correspondent pas.");
      if (p1 !== p2) return showFeedback("Les deux mots de passe ne correspondent pas.");
      if (p1.length < 8) return showFeedback("Le mot de passe doit contenir au moins 8 caractères.");
      if (!question || !answer) return showFeedback("Veuillez renseigner la question et la réponse secrètes.");
      if (!accepted) return showFeedback("Vous devez accepter intégralement la Charte éthique et de sécurité de BegiBerde.");

      if (isFdo && !isInstitutionalEmail(e1) && !isModeratorEmail(e1)) {
        return showFeedback(
          "Accès Forces de l'ordre refusé : l'adresse e-mail doit se terminer exactement par <strong>@gendarmerie.interieur.gouv.fr</strong> ou <strong>@interieur.gouv.fr</strong>."
        );
      }

      const users = loadUsers();
      if (users[e1]) {
        return showFeedback("Un compte existe déjà pour cette adresse e-mail. Connectez-vous ou utilisez « Mot de passe oublié ? ».");
      }

      const role = isFdo ? "operationnel" : "citoyen";
      const passwordHash = await sha256(e1 + ":" + p1);
      const answerHash = await sha256(e1 + ":qa:" + answer);
      const accessCode = isFdo ? generateLightAccessCode(e1) : null;

      users[e1] = {
        email: e1,
        role,
        passwordHash,
        secretQuestion: question,
        secretAnswerHash: answerHash,
        charterAcceptedAt: new Date().toISOString(),
        accessCode,
        locked: false
      };
      saveUsers(users);

      if (isFdo) {
        const opsUrl = cfg.urls.operationnel;
        const subject = encodeURIComponent("BegiBerde — Votre lien d'accès Édition Opérationnelle");
        const body = encodeURIComponent(
          `Bonjour,\n\nVotre adresse institutionnelle (${e1}) a été validée pour BegiBerde Édition Opérationnelle.\n\n` +
          `Lien dédié (strictement personnel — Article 4 de la Charte) : ${opsUrl}\n` +
          `Code d'accès léger associé : ${accessCode}\n\n` +
          `Ne transférez jamais ce lien à un tiers non habilité.`
        );
        if (cfg.emailRelayEndpoint) {
          fetch(cfg.emailRelayEndpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ to: e1, opsUrl, accessCode })
          }).catch(() => {});
        }
        showFeedback(
          `<strong>Compte Forces de l'ordre validé !</strong><br>` +
          `Lien Édition Opérationnelle : <a href="${opsUrl}" target="_blank" rel="noopener">${opsUrl}</a><br>` +
          `Code d'accès léger : <code>${accessCode}</code><br>` +
          `<a class="btn btn-sm btn-secondary" style="margin-top:6px;display:inline-block" href="mailto:${e1}?subject=${subject}&body=${body}">Envoyer l'e-mail récapitulatif vers ${e1}</a>`,
          "success"
        );
      } else {
        showFeedback(
          `<strong>Compte Citoyen créé avec succès !</strong><br>Lien public BegiBerde Citoyen : <a href="${cfg.urls.citoyen}" target="_blank" rel="noopener">${cfg.urls.citoyen}</a>`,
          "success"
        );
      }

      // Auto-connexion après courte confirmation si édition compatible
      setTimeout(() => {
        currentUser = {
          email: e1,
          role,
          isModerator: isModeratorEmail(e1),
          edition: effectiveEditionForUser({ role, isModerator: isModeratorEmail(e1) }),
          charterAcceptedAt: users[e1].charterAcceptedAt
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(currentUser));
        overlay.hidden = true;
        if (onAuthenticated) onAuthenticated(currentUser);
        else if (window.BegiApp?.onAuthReady) window.BegiApp.onAuthReady(currentUser);
      }, isFdo ? 2200 : 1000);
    });

    // RECUPERATION
    overlay.querySelector("#recLoadQuestionBtn").addEventListener("click", () => {
      const email = overlay.querySelector("#recEmail").value.trim().toLowerCase();
      const users = loadUsers();
      const qBox = overlay.querySelector("#recQuestionDisplay");
      if (!users[email]) {
        qBox.hidden = true;
        showFeedback("Aucun compte trouvé pour cette adresse e-mail.");
        return;
      }
      feedback.hidden = true;
      qBox.textContent = "Question secrète : " + users[email].secretQuestion;
      qBox.hidden = false;
    });

    forms.recover.addEventListener("submit", async (e) => {
      e.preventDefault();
      feedback.hidden = true;
      const email = overlay.querySelector("#recEmail").value.trim().toLowerCase();
      const ans = overlay.querySelector("#recAnswer").value.trim().toLowerCase();
      const p1 = overlay.querySelector("#recPass1").value;
      const p2 = overlay.querySelector("#recPass2").value;

      if (p1 !== p2) return showFeedback("Les deux nouveaux mots de passe ne correspondent pas.");
      const users = loadUsers();
      const rec = users[email];
      if (!rec) return showFeedback("Compte introuvable.");

      const ansHash = await sha256(email + ":qa:" + ans);
      if (ansHash !== rec.secretAnswerHash) {
        return showFeedback("Réponse à la question secrète incorrecte.");
      }

      rec.passwordHash = await sha256(email + ":" + p1);
      saveUsers(users);
      showFeedback("Mot de passe réinitialisé avec succès. Vous pouvez maintenant vous connecter.", "success");
    });
  }

  return {
    CHARTER_ARTICLES,
    initSession,
    getCurrentUser,
    logout,
    lockUserAccount,
    openCharterModal,
    renderAuthOverlay,
    getUserPrefs,
    saveUserPrefs,
    exportUserPrefsJson,
    importUserPrefsJson,
    isInstitutionalEmail,
    isModeratorEmail
  };
})();
