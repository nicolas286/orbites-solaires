// The atlas remains usable during download, on context loss and without WebGL 2.
import { config } from "./profiles.js";
import { byId } from "../astronomy.js";

// Setting a reflected attribute again can still trigger style recalculation.
function setHidden(element, hidden) {
  if (element.hidden !== hidden) element.hidden = hidden;
}

export class SystemView {
  engine = null;
  loading = false;
  failed = false;
  warning = "";
  releaseTimer = null;
  failedDiscs = new Set();
  waitTimer = null;
  slow = false;

  constructor(el, invalidate, visit) {
    this.visit = visit;
    this.canvas = el("space");
    this.notice = el("notice");
    this.retry = el("retry-render");
    this.retry.addEventListener("click", () => {
      this.select(this.currentId);
      this.invalidate();
    });
    this.button = el("settings");
    this.invalidate = invalidate;
    const dialog = document.getElementById("settings");
    this.dialog = dialog;
    this.info = el("source");
    this.settings = {};
    for (const input of dialog.querySelectorAll("[name]")) {
      const read = () => {
        this.settings[input.name] = input.type === "checkbox" ? input.checked : input.value;
      };
      read();
      input.addEventListener("change", () => {
        read();
        invalidate();
      });
    }
    this.button.addEventListener("click", () => dialog.showModal());
  }

  report = (error) => {
    this.drawError ||= error;
    this.invalidate();
  };

  select(id) {
    // A failed shader or image belongs to one visit, not to the renderer.
    this.stopWaiting();
    this.slow = false;
    this.failedDiscs.clear();
    this.currentId = id;
    this.blocked = this.reduced = this.drawError = false;
    if (!this.failed) this.warning = "";
    this.engine?.resetFailures();
  }

  stopWaiting() {
    clearTimeout(this.waitTimer);
    this.waitTimer = null;
  }

  waitForFrame() {
    if (this.waitTimer !== null) return;
    // Rendering is demand-driven. A missing completion callback must still
    // wake a paused scene, including on a phone with reduced motion enabled.
    this.waitTimer = setTimeout(() => {
      this.waitTimer = null;
      // The visibilitychange handler schedules a new draw on return.
      if (document.hidden || this.engine?.lost) return;
      if (!this.slow) {
        this.slow = true;
      } else {
        this.blocked = true;
        this.warning = "Chargement 3D interrompu · carte classique";
        this.engine?.release();
      }
      this.invalidate();
    }, this.slow ? 10000 : 1500);
  }

  plan(body, detail, diameter) {
    if (!this.engine) {
      this.destination = { body, detail, diameter };
      this.prepare();
    } else if (!this.failed && !this.blocked) {
      this.engine.plan(body, detail, diameter, this.settings);
    }
  }

  cancelPlan() {
    this.destination = null;
    this.engine?.cancelPlan();
  }

  async prepare() {
    if (this.engine || this.loading || this.failed) return;
    this.loading = true;
    try {
      const { SystemEngine } = await import("./engine.js");
      this.engine = new SystemEngine(this.canvas, this.invalidate, this.report);
      if (this.destination) {
        const { body, detail, diameter } = this.destination;
        this.destination = null;
        this.engine.plan(body, detail, diameter, this.settings);
      }
    } catch (error) {
      console.warn("Orbites 3D", error);
      this.failed = true;
      this.warning = "Rendu 3D indisponible · carte classique";
    } finally {
      this.loading = false;
      this.invalidate();
    }
  }

  beginAtlas(preview, viewport) {
    if (this.failed || this.blocked || (preview && this.reduced) || this.engine?.lost) return false;
    if (!this.engine) {
      this.prepare();
      return false;
    }
    clearTimeout(this.releaseTimer);
    this.releaseTimer = null;
    this.engine.beginAtlas(this.settings, preview, viewport);
    return true;
  }

  disc(ctx, item, view, clock, dpr) {
    if (this.failedDiscs.has(item.b.id)) return false;
    try {
      return this.engine.disc(ctx, item, view, clock, this.settings, dpr);
    } catch (error) {
      console.warn("Orbites · atlas · " + item.b.name, error);
      // Only this miniature falls back to Canvas. The primary view has
      // separate materials and must still get its first draw.
      this.failedDiscs.add(item.b.id);
      return false;
    }
  }

  draw(frame) {
    let visible = false;
    if (!frame && this.engine?.terrain) this.engine.clearTerrain();
    if (!frame && this.engine?.photos) this.engine.pausePhotos();
    if (frame) {
      clearTimeout(this.releaseTimer);
      this.releaseTimer = null;
      if (!this.engine) this.prepare();
      if (frame.object.b.id !== this.currentId) this.select(frame.object.b.id);
      if (this.engine && !this.failed && !this.blocked) {
        try {
          visible = this.engine.draw({
            ...frame, settings: this.settings, reduced: this.reduced, slow: this.slow,
          });
        } catch (error) {
          console.warn("Orbites 3D · " + frame.object.b.name, error);
          this.drawError = error;
        }
        if (this.drawError) {
          visible = false;
          const error = this.drawError;
          this.drawError = false;
          this.blocked = this.reduced;
          this.reduced = true;
          this.warning = this.blocked
            ? frame.object.b.name + " · carte classique · " + errorSummary(error)
            : "Rendu 3D simplifié";
          this.engine.release();
          this.invalidate();
        }
      }
    } else if (this.engine && !this.releaseTimer) {
      this.releaseTimer = setTimeout(() => this.engine.release(), 5000);
    }
    if (frame && !visible && !this.failed && !this.blocked && !this.engine?.lost)
      this.waitForFrame();
    else this.stopWaiting();
    setHidden(this.retry, !frame || !this.blocked);
    setHidden(this.canvas, !visible);
    const id = visible ? String(frame.object.b.id) : "";
    if (this.canvas.dataset.body !== id) this.canvas.dataset.body = id;
    setHidden(this.button, !visible);
    if (visible) this.describe(frame.object.b, frame.object.b.id===499 && frame.flight?.ready ? frame.flight.local ? "melas" : "mars" : "");
    setHidden(this.info, !visible || !this.info.textContent);
    const degraded = frame && this.engine?.degraded;
    const status = frame
      ? this.warning ||
        (this.engine?.lost
          ? "Contexte WebGL perdu · carte classique"
          : degraded
            ? visible
              ? "Texture détaillée indisponible · résolution réduite"
              : "Texture indisponible · carte classique"
            : visible
              ? ""
              : "Chargement du rendu 3D…")
      : "";
    if (this.notice.textContent !== status) this.notice.textContent = status;
    setHidden(this.notice, !status);
    return visible;
  }

  drawNames(ctx, targets, hits, hover, family, size, solarContact) {
    const { width, height } = targets;
    const top = width <= 760 || height <= 540 ? 61 : 37;
    const bounds = [];
    ctx.save();
    ctx.font = "500 " + size + "px " + family;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.shadowColor = "#01040a";
    ctx.shadowBlur = 4;
    for (const item of targets.visible) {
      const { b, x, y, r } = item;
      const glare = this.settings.solarGlare && b.id === 10;
      if (r < 2.5 && (!glare || hover === b.id) && targets.front(x, y, false) === b) {
        ctx.beginPath();
        ctx.arc(x, y, hover === b.id ? 5 : 3.3, 0, Math.PI * 2);
        ctx.strokeStyle = hover === b.id ? "#91e9da" : b.color + "99";
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      const w = Math.ceil(ctx.measureText(b.name).width) + 16;
      const h = size + 10;
      const margin = glare ? 21 : 8;
      const dx = r + margin + 1 + w / 2,
        dy = r + margin + h / 2;
      const positions = [
        [x, y + dy],
        [x, y - dy],
        [x + dx, y],
        [x - dx, y],
        [x, y],
      ];
      const grazing = glare && solarContact;
      const limit = r + Math.max(52, w);
      if (grazing) {
        const { nx, ny } = solarContact;
        const offset = limit - 1;
        const tangent = offset + 27;
        positions.unshift(
          [x + nx * offset, y + ny * offset],
          [x + ny * tangent, y - nx * tangent],
          [x - ny * tangent, y + nx * tangent],
        );
      }
      for (const [cx, cy] of positions) {
        const left = Math.max(8, Math.min(width - w - 8, cx - w / 2));
        const upper = Math.max(top, Math.min(height - 54 - h, cy - h / 2));
        if (
          bounds.some(
            ([a, c, d, e]) =>
              left < a + d + 6 && left + w + 6 > a && upper < c + e + 6 && upper + h + 6 > c,
          )
        )
          continue;
        const mx = left + w / 2,
          my = upper + h / 2;
        // A clipped planet may fill the frame. Only then allow a label
        // over its own limb. Never put it over another foreground body.
        const separation = Math.hypot(mx - x, my - y);
        const onDisc = separation < r;
        if (grazing && separation < r + 42) continue;
        if (onDisc && r < Math.min(width, height) * 0.23) continue;
        if (separation > limit + (grazing ? 27 : 0)) continue;
        const front = targets.front(mx, my, false);
        if (front && front !== b) continue;
        if (
          targets.visible.some(
            (other) =>
              other !== item &&
              other.r >= r &&
              Math.abs(other.x - mx) < w / 2 + other.r &&
              Math.abs(other.y - my) < h / 2 + other.r,
          )
        )
          continue;
        const label = [left, upper, w, h];
        hits.push({ b, label });
        bounds.push(label);
        if (onDisc || hover === b.id) {
          ctx.fillStyle = "#071421dc";
          ctx.beginPath();
          ctx.roundRect(left, upper, w, h, 7);
          ctx.fill();
        }
        ctx.fillStyle = hover === b.id ? "#91e9da" : b.id === 10 ? "#ffcd85" : "#e2edf9";
        ctx.fillText(b.name, mx, my);
        break;
      }
    }
    ctx.restore();
  }

  describe(b, terrain) {
    const p = config(b),
      s = this.settings,
      science = s.mode === "science";
    const dark = this.engine.current?.eclipsed;
    const fragments = !!p.rings && this.engine.current?.rings?.particles?.group.visible;
    const surveys=this.engine.terrain?.planet?.stereo;
    const relief=surveys?.local.area.w>0 ? "CTX / HiRISE" : surveys?.regional.area.w>0 ? "HRSC" : "";
    const photos=this.engine.photos?.active && (this.engine.photos.regional ? 'regional' : 'global');
    const state = [p.id, science, s.atmosphere, s.jets, s.storms, s.enhanced, dark, s.fillLight, fragments, s.literal, terrain, photos, relief].join();
    if (state === this.description) return;
    this.description = state;
    const companion = b.moon ? byId[b.parent] : b.sats.length === 1 ? b.sats[0] : null;
    const earth = b.id === 399 || companion?.id === 399;
    const options = {
      atmosphere: earth || !!p.atmosphere || (companion && !!config(companion).atmosphere),
      cities: earth,
      clouds: earth,
      jets: p.jets,
      enhanced: p.family === "iceGiant",
      storms: b.id === 499,
      ctx: !!p.atlas,
      mode: b.id !== 399 && b.id !== 10,
      fillLight: b.id !== 10,
    };
    for (const [name, show] of Object.entries(options))
      this.dialog.querySelector('[name="' + name + '"]').closest("label").hidden = !show;
    this.dialog.querySelector("#titre-rendu").textContent = b.name + " · Rendu";
    const landmarks = this.dialog.querySelector("#landmarks");
    landmarks.hidden = !p.sites && !companion;
    landmarks.replaceChildren();
    if (companion) {
      const button = document.createElement("button");
      const article = companion.id === 399 || companion.id === 301 ? "la " : "";
      button.textContent = "Voir " + article + companion.name;
      button.addEventListener("click", () => {
        this.dialog.close();
        this.visit(b, { companion });
      });
      landmarks.append(button);
    }
    for (const site of p.sites || []) {
      const button = document.createElement("button");
      button.textContent = site[0];
      button.addEventListener("click", () => {
        this.dialog.close();
        if (b.id === 606) {
          this.dialog.querySelector("[name=atmosphere]").checked = false;
          s.atmosphere = false;
        }
        this.visit(b, site);
      });
      landmarks.append(button);
    }
    const parts = [];
    if (fragments) parts.push(b.id === 699 ? "Fragments de glace simulés" :
      "Anneau " + p.ringSystem.name + " · Fragments simulés");
    if (dark) parts.push(s.fillLight ? "Éclipse · éclairage pédagogique" : "Éclipse totale");
    if (b.id === 10) parts.push("Activité solaire simulée");
    else if (p.radar && s.atmosphere) parts.push("Atmosphère simulée");
    else {
      if (p.radar)
        parts.push(
          b.id === 299 ? "Radar Magellan" : science ? "Radar Cassini HiSAR" : "HiSAR · fond Cassini ISS",
        );
      if (b.asteroid) {
        parts.push(b.number === 1 ? "Planète naine · Dawn" : b.number === 4 ? "Dawn · relief mesuré" :
          p.model && this.engine.resources.spheres.shapes.get(b.number) ? "Forme DAMIT" : "Forme approximative");
      }
      if (p.smallMoon) parts.push("Forme approximative");
      if (b.comet) {
        parts.push(b.designation, "Noyau approximatif");
        if (science) parts.push("Sans carte de surface");
        else if (!s.literal) parts.push("Queues amplifiées");
      }
      if (b.id === 999) parts.push("New Horizons · MVIC");
      if (b.id === 901) parts.push("New Horizons · LORRI");
      if (b.number === 136108) parts.push("Forme approximative");
      if (p.coverage === "unknown" && !b.comet)
        parts.push(science ? "Sans carte de surface" : "Surface simulée");
      if (p.coverage === "masked")
        parts.push(science ? "Hachures · données absentes" : "Zones manquantes reconstruites");
      if (p.coverage === "lroc")
        parts.push(science ? "Pôles bleutés · albédo laser" : "LROC · relief LOLA");
      if (photos && b.id===301) parts.push("WAC HD");
      else if (photos) parts.push(photos==="regional" ? "MOLA + CTX / THEMIS · Couleur indicative" : "MOLA + CTX · Couleur indicative");
      else if (terrain==="mars") parts.push("MOLA · Carte illustrative");
      else if (terrain) parts.push(science ? "CTX + HiRISE · Hachures sur les lacunes interpolées" : "CTX + HiRISE · Couleur simulée");
      else if (science && p.coverage === "atlas" && b.id !== 399) parts.push("Carte illustrative");
      if (relief) parts.push("Relief " + relief);
      if (!science && p.jets && s.jets) parts.push("Jets simulés");
      if (!science && b.id === 499 && s.storms && s.atmosphere) parts.push("Poussière simulée");
      if (p.family === "iceGiant" && s.enhanced) parts.push("Couleurs accentuées");
    }
    this.info.textContent = parts.join(" · ");
  }
}

// Keep diagnostics on the device. Include a source location even if the
// console was closed at the time of the failure.
function errorSummary(error) {
  if (!["127.0.0.1", "localhost", "[::1]"].includes(location.hostname))
    return "Échec du rendu 3D";
  const where = error.stack?.match(/[\w.-]+\.js:\d+:\d+/g)?.slice(0, 2).join(" ← ");
  const message = String(error.message || error).replace(/\s+/g, " ").trim();
  return message.slice(0, 115) + (where ? " (" + where + ")" : "");
}
