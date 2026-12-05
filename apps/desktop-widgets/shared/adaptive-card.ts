import { ADAPTIVE_GLASS } from "../design/glass-tokens";
import { deepLink } from "./links";
import type { WidgetBoard, WidgetRow, WidgetShortcut, WidgetTone, WidgetView } from "./view-model";

/**
 * Cartes Adaptive Card pour le Widget Board de Windows 11 (ADR-016 §1).
 * Version 1.5 : à confirmer par le spike sur un poste réel (voir SPIKE.md).
 * Les liens passent par `Action.OpenUrl`, ou par `Action.Execute` (verbe `open`) si le spike montre que le Widget Board
 * ne gère pas `OpenUrl` ; le provider natif ouvre alors `data.url`.
 * Habillage « glass » : conteneurs `emphasis` à coins arrondis (jetons dans `design/glass-tokens.ts`) et, en option,
 * une image de fond translucide. Le flou réel n'existe pas dans une Adaptive Card : voir SPIKE.md.
 */
export const ADAPTIVE_CARD_VERSION = "1.5";
export const ADAPTIVE_CARD_SCHEMA = "http://adaptivecards.io/schemas/adaptive-card.json";

export type CardLinkMode = "openUrl" | "execute";

export type CardOptions = {
  baseUrl: string;
  linkMode?: CardLinkMode;
  /** Ajoute `backgroundImage` (`{baseUrl}/widget/glass-bg.png`). Désactivé par défaut : non validé sur le Widget Board. */
  glassBackground?: boolean;
};

type CardElement = Record<string, unknown>;

const COLORS: Record<WidgetTone, string> = {
  neutral: "Default",
  info: "Accent",
  warning: "Warning",
  danger: "Attention",
};

function action(path: string, title: string | undefined, options: CardOptions): CardElement {
  const url = deepLink(options.baseUrl, path);
  if (options.linkMode === "execute") {
    return { type: "Action.Execute", ...(title ? { title } : {}), verb: "open", data: { url } };
  }
  return { type: "Action.OpenUrl", ...(title ? { title } : {}), url };
}

function text(value: string, extra: CardElement = {}): CardElement {
  return { type: "TextBlock", text: value, wrap: true, ...extra };
}

function row(item: WidgetRow, options: CardOptions): CardElement {
  const items: CardElement[] = [text(item.title, { weight: "Bolder", maxLines: 1, wrap: false })];
  const meta = [item.subtitle].filter(Boolean).join(" · ");
  if (item.badge) {
    items.push(
      text(meta ? `${item.badge.label} · ${meta}` : item.badge.label, {
        size: "Small",
        color: COLORS[item.badge.tone],
        spacing: "None",
        maxLines: 1,
        wrap: false,
      }),
    );
  } else if (meta) {
    items.push(text(meta, { size: "Small", isSubtle: true, spacing: "None", maxLines: 1, wrap: false }));
  }
  return {
    type: "Container",
    style: ADAPTIVE_GLASS.rowStyle,
    roundedCorners: ADAPTIVE_GLASS.roundedCorners,
    spacing: "Small",
    items,
    selectAction: action(item.path, undefined, options),
  };
}

function section(title: string, rows: WidgetRow[], options: CardOptions): CardElement[] {
  if (rows.length === 0) return [];
  return [
    text(title, { size: "Small", weight: "Bolder", isSubtle: true, spacing: "Medium" }),
    ...rows.map((entry) => row(entry, options)),
  ];
}

function counter(value: number, label: string): CardElement {
  return {
    type: "Column",
    width: "stretch",
    style: ADAPTIVE_GLASS.counterStyle,
    roundedCorners: ADAPTIVE_GLASS.roundedCorners,
    items: [
      text(String(value), { size: "ExtraLarge", weight: "Bolder", wrap: false }),
      text(label, { size: "Small", isSubtle: true, spacing: "None", wrap: false }),
    ],
  };
}

function boardBody(board: WidgetBoard, banner: { tone: WidgetTone; text: string } | null, options: CardOptions) {
  const body: CardElement[] = [
    {
      type: "Container",
      selectAction: action(board.headerPath, undefined, options),
      items: [
        text("Aujourd'hui", { weight: "Bolder", size: "Medium", wrap: false }),
        ...(board.size !== "compact" && board.dateLabel
          ? [text(board.dateLabel, { size: "Small", isSubtle: true, spacing: "None", wrap: false })]
          : []),
      ],
    },
    {
      type: "ColumnSet",
      spacing: "Small",
      columns: [
        counter(board.counts.appointments, "rendez-vous"),
        counter(board.counts.tasks, board.counts.tasks > 1 ? "tâches" : "tâche"),
      ],
    },
  ];

  if (banner) {
    body.push(text(banner.text, { size: "Small", color: COLORS[banner.tone], spacing: "Small" }));
  }

  body.push(
    text(
      board.hud.rings.map((ring) => `${ring.label}: ${ring.metric}`).join(" · "),
      { size: "Small", isSubtle: true, spacing: "Medium" },
    ),
  );
  if (board.hud.meters.some((meter) => meter.metric !== "N/D")) {
    body.push(
      text(
        board.hud.meters.map((meter) => `${meter.label}: ${meter.metric}`).join(" · "),
        { size: "Small", isSubtle: true, spacing: "Small" },
      ),
    );
  }
  if (board.hud.statusLine) {
    body.push(text(board.hud.statusLine, { size: "Small", isSubtle: true, spacing: "Small" }));
  }

  if (board.emptyDay) {
    body.push(text("Rien de prévu aujourd'hui", { weight: "Bolder", spacing: "Medium" }));
    return body;
  }

  if (board.size === "compact") {
    if (board.nextAction) {
      body.push(
        text("Prochaine action", { size: "Small", isSubtle: true, spacing: "Medium" }),
        row(board.nextAction, options),
      );
    }
    return body;
  }

  body.push(...section("Rendez-vous", board.appointments, options));
  body.push(...section("Tâches", board.tasks, options));

  if (board.footer.length > 0) {
    body.push(
      text(board.footer.join(" · "), { size: "Small", isSubtle: true, spacing: "Medium" }),
    );
  }
  if (board.size === "large" && board.dataTime) {
    body.push(text(`Données de ${board.dataTime}`, { size: "Small", isSubtle: true, spacing: "Small" }));
  }
  return body;
}

function buttons(shortcuts: WidgetShortcut[], withRefresh: boolean, options: CardOptions): CardElement[] {
  const actions = shortcuts.map((shortcut) => action(shortcut.path, shortcut.label, options));
  if (withRefresh) actions.push({ type: "Action.Execute", title: "Actualiser", verb: "refresh" });
  return actions;
}

/** Carte complète (corps + actions) pour une vue, un format et une instance donnés. */
export function buildAdaptiveCard(view: WidgetView, size: "compact" | "medium" | "large", options: CardOptions) {
  const withRefresh = size === "large" && view.canRefresh;
  let body: CardElement[];
  let actions: CardElement[];

  if (view.kind === "message") {
    body = [
      text(view.title, { weight: "Bolder", size: size === "compact" ? "Default" : "Medium", color: COLORS[view.tone] }),
      ...(view.detail && size !== "compact" ? [text(view.detail, { isSubtle: true, size: "Small" })] : []),
    ];
    actions = [
      ...(view.action ? [action(view.action.path, view.action.label, options)] : []),
      ...(withRefresh ? [{ type: "Action.Execute", title: "Actualiser", verb: "refresh" }] : []),
    ];
  } else {
    body = boardBody(view.board, view.banner, options);
    actions = size === "large" ? buttons(view.board.shortcuts, withRefresh, options) : [];
  }

  return {
    type: "AdaptiveCard",
    $schema: ADAPTIVE_CARD_SCHEMA,
    version: ADAPTIVE_CARD_VERSION,
    ...(options.glassBackground
      ? {
          backgroundImage: {
            url: deepLink(options.baseUrl, ADAPTIVE_GLASS.backgroundImagePath),
            fillMode: "cover",
          },
        }
      : {}),
    body,
    ...(actions.length > 0 ? { actions } : {}),
  };
}
