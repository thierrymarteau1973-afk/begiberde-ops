/**
 * BegiBerde — Module de sécurité safety_guard.js
 * Protection absolue des forces de l'ordre et des secours (Articles 3, 5 et 7 de la Charte).
 *
 * Inspecte côté client chaque saisie utilisateur (notes privées, dossiers, recherche,
 * champs d'alerte ou de partage) selon 4 critères pondérés :
 * 1. Détection directe (localisation / signalement d'un dispositif de police, gendarmerie, CRS, secours)
 * 2. Incohérence / dissonance sémantique (lexique anodin + marqueurs opérationnels GPS/PK/horaires/effectifs)
 * 3. Argot et périphrases de contournement
 * 4. Obfuscation volontaire (leetspeak, espacements artificiels, séparateurs ou abréviations inhabituelles)
 *
 * Déclenche une suspension préventive, le rappel des Articles 3 et 5,
 * 3 questions de levée de doute + reformulation en clair obligatoire,
 * et le blocage effectif (voire désactivation locale du compte en cas de récidive).
 */

window.SafetyGuard = (() => {
  const INCIDENT_KEY_PREFIX = "begiberde_safety_incidents_";

  const DIRECT_FORCES_TERMS = [
    /\b(police|policier|policiers|gendarme|gendarmes|gendarmerie|crs|bac|psig|gign|raid|bri|pm|police\s+municipale|douanes|sapeurs?\s*-?\s*pompiers?|pompiers?|samu|smur|securite\s+civile)\b/i,
    /\b(controle\s+routier|barrage\s+(de\s+)?(police|gendarmerie|crs|filtrant)|patrouille|fourgon|camion\s+bleu|estafette|vehicule\s+de\s+secours|dispositif\s+(policier|de\s+secours|de\s+securite))\b/i
  ];

  const LOCATION_ACTION_TERMS = [
    /\b(position|localis|situe|poste|postes|gare|gares|stationne|stationnes|deplace|deplacement|arrive|arrivent|direction|vers|route|rue|avenue|rond\s*-?\s*point|carrefour|peage|sortie|entree|pont|tunnel|parking|foret|bois|chemin|sentier|nord|sud|est|ouest|effectif|effectifs|combien|nombre)\b/i,
    /\b([dnra]\s?-?\s?\d{1,4}|pk\s?\d+|km\s?\d+)\b/i,
    /\b\d{1,2}\s?[h:]\s?\d{2}\b/i,
    /-?\d{1,2}\.\d{3,}\s*[,;\s]\s*-?\d{1,3}\.\d{3,}/
  ];

  const BENIGN_COVER_WORDS = [
    /\b(champignons?|cepes?|girolles?|meteo|nuages?|pluie|randonnee|balade|oiseaux?|canards?|lapins?|sangliers?|cerfs?|pique\s*-?\s*nique|cueillette|promenade|velo|peche|fleurs?|arbres?|moutons?|vaches?)\b/i
  ];

  const OPERATIONAL_MARKERS = [
    /-?\d{1,2}\.\d{3,}\s*[,;\s]\s*-?\d{1,3}\.\d{3,}/, // GPS
    /\b(pk\s?\d+|pr\s?\d+|[adnr]\s?-?\s?\d{1,4}|rn\s?\d+|rd\s?\d+)\b/i, // Axes / PK
    /\b([01]?\d|2[0-3])\s?h\s?[0-5]\d\b/i, // Horaires précis
    /\b(\d{1,3}\s?(camions?|fourgons?|vehicules?|voitures?|vans?|gars|hommes?|unites?|equipages?|motos?|helic[o0]))\b/i,
    /\b(en\s+direction\s+de|axe\s+|sens\s+(nord|sud|est|ouest|entrant|sortant)|point\s+de\s+blocage|perimetre|bouclage|repli)\b/i
  ];

  const SLANG_PERIPHRASES = [
    { re: /\b(les\s+bleus|hommes?\s+en\s+bleu|schtroumpfs?|poulets?|keufs?|condes?|pandores?|kepis?|volaille|flics?|flicaille|cognes?|bavures?|roussins?)\b/i, label: "Argot désignant les forces de l'ordre", score: 45 },
    { re: /\b(gyros?|gyrophares?|comite\s+d['’]accueil|barbecue\s+bleu|maison\s+poulaga|jumelles|hiboux|radar\s+mobile|boite\s+a\s+images)\b/i, label: "Périphrase de signalement routier ou policier", score: 40 },
    { re: /\b(barrage|filtrage|bouclage|nasse|encerclement|renforts?\s+en\s+approche|convoi\s+bleu)\b/i, label: "Marqueur de dispositif de maintien de l'ordre", score: 38 }
  ];

  function normalizeText(str) {
    return (str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "");
  }

  function deobfuscate(str) {
    const map = {
      "0": "o", "1": "i", "3": "e", "4": "a", "5": "s",
      "7": "t", "8": "b", "@": "a", "$": "s", "!": "i"
    };
    const collapsed = normalizeText(str)
      .toLowerCase()
      .replace(/\b([a-z0-9])(?:[\s._\-*\/\\]+([a-z0-9])){2,}\b/g, (m) => m.replace(/[\s._\-*\/\\]+/g, ""))
      .replace(/[0134578@$!]/g, (c) => map[c] || c);
    return collapsed;
  }

  function detectObfuscation(raw) {
    const findings = [];
    const spacedPattern = /\b[a-zA-Z](?:[\s._\-*\/]{1,2}[a-zA-Z]){2,}\b/g;
    const leetPattern = /\b[a-zA-Z]*[0134578@$!][a-zA-Z0134578@$!]{2,}\b/g;
    const hasSpaced = spacedPattern.test(raw);
    const hasLeet = leetPattern.test(raw);
    const decoded = deobfuscate(raw);
    const decodedHitsForces = DIRECT_FORCES_TERMS.some((re) => re.test(decoded)) ||
      SLANG_PERIPHRASES.some((s) => s.re.test(decoded));

    if ((hasSpaced || hasLeet) && decodedHitsForces) {
      findings.push("Obfuscation volontaire détectée (leetspeak ou espacements artificiels masquant un terme sensible)");
    }
    return { flagged: findings.length > 0, findings, decoded };
  }

  function analyze(text, contextLabel = "saisie") {
    const raw = (text || "").trim();
    if (!raw) return { allowed: true, score: 0, severity: "none", reasons: [] };

    const norm = normalizeText(raw);
    const reasons = [];
    let score = 0;
    let directBlock = false;

    // 1. Détection directe
    const hasForceTerm = DIRECT_FORCES_TERMS.some((re) => re.test(norm));
    const hasLocationOrOps = LOCATION_ACTION_TERMS.some((re) => re.test(norm)) ||
      OPERATIONAL_MARKERS.some((re) => re.test(norm));

    if (hasForceTerm && hasLocationOrOps) {
      score += 80;
      directBlock = true;
      reasons.push("Critère 1 (Détection directe) : mention explicite de forces de l'ordre ou de secours associée à une localisation, un horaire, un axe ou un effectif.");
    } else if (hasForceTerm && /\b(vu|vus|presence|attention|eviter|contourner|planque|cache|embuscade|signal|signale)\b/i.test(norm)) {
      score += 75;
      directBlock = true;
      reasons.push("Critère 1 (Détection directe) : signalement opérationnel visant la présence ou le contournement d'un dispositif de secours ou de forces de l'ordre.");
    }

    // 2. Dissonance sémantique (lexique anodin + marqueurs opérationnels)
    const hasBenign = BENIGN_COVER_WORDS.some((re) => re.test(norm));
    const opsMatches = OPERATIONAL_MARKERS.filter((re) => re.test(norm)).length;
    if (hasBenign && opsMatches >= 2) {
      score += 55;
      reasons.push("Critère 2 (Dissonance sémantique) : mélange inhabituel entre un vocabulaire courant/nature et plusieurs marqueurs opérationnels (GPS, axe routier/PK, horaire précis ou effectifs).");
    } else if (opsMatches >= 3) {
      score += 45;
      reasons.push("Critère 2 (Dissonance sémantique) : concentration anormale de marqueurs tactiques (coordonnées, axe, horaire, effectifs) dans une saisie libre.");
    }

    // 3. Argot et périphrases
    for (const item of SLANG_PERIPHRASES) {
      if (item.re.test(norm)) {
        score += item.score;
        reasons.push(`Critère 3 (Argot / périphrase) : ${item.label}.`);
      }
    }

    // 4. Obfuscation volontaire
    const obf = detectObfuscation(raw);
    if (obf.flagged) {
      score += 70;
      reasons.push(`Critère 4 (Obfuscation volontaire) : ${obf.findings[0]}.`);
      if (hasLocationOrOps) {
        directBlock = true;
      }
    }

    if (score >= 40) {
      return {
        allowed: false,
        directBlock,
        score: Math.min(100, score),
        severity: directBlock || score >= 75 ? "critical" : "warning",
        reasons,
        contextLabel,
        originalText: raw
      };
    }

    return { allowed: true, score, severity: "none", reasons: [] };
  }

  function getUserIncidentKey() {
    const email = (window.BegiAuth && window.BegiAuth.getCurrentUser()?.email) || "anonyme";
    return INCIDENT_KEY_PREFIX + email.toLowerCase();
  }

  function recordIncident(reason) {
    const key = getUserIncidentKey();
    const list = JSON.parse(localStorage.getItem(key) || "[]");
    list.push({ at: new Date().toISOString(), reason });
    localStorage.setItem(key, JSON.stringify(list));

    // Article 7 : blocage local du compte après 3 récidives avérées (hors modérateur)
    const user = window.BegiAuth && window.BegiAuth.getCurrentUser();
    if (list.length >= 3 && user && !user.isModerator) {
      if (window.BegiAuth && typeof window.BegiAuth.lockUserAccount === "function") {
        window.BegiAuth.lockUserAccount(user.email, "Récidive détectée par safety_guard.js (Article 7 de la Charte).");
      }
    }
    return list.length;
  }

  /**
   * Inspecte un texte et, en cas d'alerte, ouvre la modale de suspension préventive
   * avec rappel des Articles 3 & 5, 3 questions de levée de doute et reformulation en clair.
   * Retourne une Promise<{ approved: boolean, text: string, blocked: boolean }>.
   */
  function inspectAndEnforce(text, contextLabel = "cette saisie") {
    const report = analyze(text, contextLabel);
    if (report.allowed) {
      return Promise.resolve({ approved: true, text, blocked: false });
    }

    return new Promise((resolve) => {
      openDoubtResolutionModal(report, resolve);
    });
  }

  function openDoubtResolutionModal(report, resolve) {
    const existing = document.getElementById("safetyGuardModal");
    if (existing) existing.remove();

    const modal = document.createElement("div");
    modal.id = "safetyGuardModal";
    modal.className = "modal-backdrop open";
    modal.setAttribute("role", "alertdialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "sgModalTitle");

    const reasonsHtml = report.reasons.map((r) => `<li>${escapeHtml(r)}</li>`).join("");

    modal.innerHTML = `
      <div class="modal-card modal-danger" style="max-width: 680px;">
        <div class="modal-header danger-header">
          <div>
            <span class="badge badge-danger">SUSPENSION PRÉVENTIVE — SAFETY GUARD</span>
            <h2 id="sgModalTitle">Alerte de conformité détectée (${escapeHtml(report.contextLabel)})</h2>
          </div>
        </div>
        <div class="modal-body">
          <div class="alert-box alert-danger">
            <strong>Indice d'anomalie : ${report.score}/100</strong>
            <ul>${reasonsHtml}</ul>
          </div>

          <div class="charter-excerpt">
            <p><strong>Rappel — Article 3 (Protection absolue des forces de l'ordre et des secours) :</strong>
            La sécurité des gendarmes, policiers, sapeurs-pompiers, SAMU et de la sécurité civile est non négociable. Il est formellement interdit d'utiliser BegiBerde, ses boutons d'alerte, ses dossiers, ses notes ou ses canaux de partage pour signaler, localiser ou diffuser en temps réel la position, les déplacements, les effectifs ou les dispositifs des forces de l'ordre ou des secours, ou pour entraver une opération.</p>
            <p><strong>Rappel — Article 5 (Détection des langages codés et intrusions malveillantes) :</strong>
            En cas d'alerte lexicale, de dissonance sémantique ou d'obfuscation, une procédure de levée de doute et de reformulation en clair est exigée.</p>
          </div>

          <form id="sgResolutionForm" class="sg-form">
            <h3>Procédure obligatoire de levée de doute (3 questions)</h3>

            <div class="sg-question">
              <label>1. Votre saisie vise-t-elle, directement ou indirectement, à localiser, signaler ou suivre des forces de l'ordre ou des secours ?</label>
              <div class="sg-radios">
                <label><input type="radio" name="sg_q1" value="non" required> Non, en aucun cas</label>
                <label><input type="radio" name="sg_q1" value="oui"> Oui</label>
              </div>
            </div>

            <div class="sg-question">
              <label>2. Confirmez-vous que votre saisie porte exclusivement sur une observation écologique, réglementaire ou scientifique légitime ?</label>
              <div class="sg-radios">
                <label><input type="radio" name="sg_q2" value="oui" required> Oui, exclusivement</label>
                <label><input type="radio" name="sg_q2" value="non"> Non</label>
              </div>
            </div>

            <div class="sg-question">
              <label>3. Acceptez-vous d'éliminer tout terme codé, argotique, ambigu ou marqueur tactique de votre texte ?</label>
              <div class="sg-radios">
                <label><input type="radio" name="sg_q3" value="oui" required> Oui, je reformule en clair</label>
                <label><input type="radio" name="sg_q3" value="non"> Non, je refuse</label>
              </div>
            </div>

            <div class="form-group">
              <label for="sgReformulation"><strong>Reformulation en clair obligatoire :</strong></label>
              <textarea id="sgReformulation" rows="3" placeholder="Réécrivez votre observation en français clair, sans localisation de forces de l'ordre ni langage codé..." required></textarea>
              <div id="sgErrorMsg" class="form-error" hidden></div>
            </div>

            <div class="modal-actions">
              <button type="button" id="sgCancelBtn" class="btn btn-secondary">Annuler et bloquer la saisie</button>
              <button type="submit" class="btn btn-primary">Valider la levée de doute</button>
            </div>
          </form>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const cancelBtn = modal.querySelector("#sgCancelBtn");
    const form = modal.querySelector("#sgResolutionForm");
    const errEl = modal.querySelector("#sgErrorMsg");

    cancelBtn.addEventListener("click", () => {
      const count = recordIncident("Saisie suspendue et annulée : " + report.reasons.join(" | "));
      modal.remove();
      if (window.BegiUI && window.BegiUI.toast) {
        window.BegiUI.toast(`Saisie bloquée par safety_guard.js (incident ${count}/3 — Article 7).`, "danger");
      }
      resolve({ approved: false, text: "", blocked: true });
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      errEl.hidden = true;
      const q1 = form.querySelector('input[name="sg_q1"]:checked')?.value;
      const q2 = form.querySelector('input[name="sg_q2"]:checked')?.value;
      const q3 = form.querySelector('input[name="sg_q3"]:checked')?.value;
      const reformulated = form.querySelector("#sgReformulation").value.trim();

      if (q1 === "oui" || q2 === "non" || q3 === "non") {
        const count = recordIncident("Intention non conforme ou refus de levée de doute.");
        modal.remove();
        if (window.BegiUI && window.BegiUI.toast) {
          window.BegiUI.toast(
            `Blocage définitif de la saisie conformément aux Articles 3 et 7 de la Charte (incident ${count}/3).`,
            "danger"
          );
        }
        resolve({ approved: false, text: "", blocked: true });
        return;
      }

      if (!reformulated || reformulated.length < 3) {
        errEl.textContent = "Veuillez saisir une reformulation claire et explicite.";
        errEl.hidden = false;
        return;
      }

      const recheck = analyze(reformulated, report.contextLabel);
      if (!recheck.allowed) {
        recordIncident("Contournement persistant dans la reformulation.");
        errEl.textContent =
          "Votre reformulation déclenche toujours une alerte de sécurité. Supprimez toute référence de localisation policière/secours ou tout langage codé.";
        errEl.hidden = false;
        return;
      }

      modal.remove();
      if (window.BegiUI && window.BegiUI.toast) {
        window.BegiUI.toast("Levée de doute validée. Reformulation en clair acceptée.", "success");
      }
      resolve({ approved: true, text: reformulated, blocked: false });
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  return {
    analyze,
    inspectAndEnforce,
    deobfuscate
  };
})();
