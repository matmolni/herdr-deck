import streamDeck, {
	action,
	type DidReceiveSettingsEvent,
	type KeyDownEvent,
	type KeyUpEvent,
	type SendToPluginEvent,
	SingletonAction,
	type WillAppearEvent,
	type WillDisappearEvent,
} from "@elgato/streamdeck";
import type { JsonObject, JsonValue } from "@elgato/utils";

import type { DeckController, KeyKind } from "./controller";

/** Every action UUID is the plugin's UUID plus one of these names. */
export const PLUGIN_UUID = "com.matmolni.herdrdeck";

/**
 * Every action is a thin adapter: the controller owns state and drawing.
 * Each instance's settings travel with it, and property inspectors ask for
 * the current agents to pin a key to.
 */
abstract class DeckAction extends SingletonAction<JsonObject> {
	protected abstract readonly kind: KeyKind;

	constructor(protected readonly controller: DeckController) {
		super();
	}

	public override onDidReceiveSettings(ev: DidReceiveSettingsEvent<JsonObject>): void {
		this.controller.updateSettings(ev.action.id, ev.payload.settings);
	}

	public override onKeyDown(ev: KeyDownEvent<JsonObject>): void {
		this.controller.keyDown(ev.action.id);
	}

	public override onKeyUp(ev: KeyUpEvent<JsonObject>): void {
		this.controller.keyUp(ev.action.id);
	}

	public override async onSendToPlugin(ev: SendToPluginEvent<JsonValue, JsonObject>): Promise<void> {
		const payload = ev.payload;
		if (typeof payload !== "object" || payload === null || Array.isArray(payload) || payload.event !== "getTargets") {
			return;
		}
		await streamDeck.ui.sendToPropertyInspector({
			event: "getTargets",
			items: [
				{ label: "Focused agent", value: "" },
				{ label: "Pinned agent", children: this.controller.targetItems() },
			],
		});
	}

	public override onWillAppear(ev: WillAppearEvent<JsonObject>): void {
		if (!ev.action.isKey()) {
			return;
		}
		const key = ev.action;
		this.controller.add(
			key.id,
			{
				coordinates: key.coordinates,
				deviceId: key.device.id,
				setImage: (image) => key.setImage(image),
				setSettings: (settings) => key.setSettings(settings),
				showAlert: () => key.showAlert(),
			},
			this.kind,
			ev.payload.settings,
		);
	}

	public override onWillDisappear(ev: WillDisappearEvent<JsonObject>): void {
		this.controller.remove(ev.action.id);
	}
}

/** A live tile for one agent; press shows it in Herdr. */
@action({ UUID: `${PLUGIN_UUID}.agent` })
export class AgentAction extends DeckAction {
	protected readonly kind = "agent";
}

/** Counts agents by state; press jumps to the one that needs you most, hold opens the deck. */
@action({ UUID: `${PLUGIN_UUID}.summary` })
export class SummaryAction extends DeckAction {
	protected readonly kind = "summary";
}

/** Which agents the deck shows: every space's, or one space's. */
@action({ UUID: `${PLUGIN_UUID}.scope` })
export class ScopeAction extends DeckAction {
	protected readonly kind = "scope";
}

/** Opens the Herdr Deck profile from any other profile. */
@action({ UUID: `${PLUGIN_UUID}.open` })
export class OpenDeckAction extends DeckAction {
	protected readonly kind = "open";
}

/** Returns to the profile the deck was opened from. */
@action({ UUID: `${PLUGIN_UUID}.back` })
export class BackAction extends DeckAction {
	protected readonly kind = "back";
}

/** Creates a Herdr space and shows it. */
@action({ UUID: `${PLUGIN_UUID}.newspace` })
export class NewSpaceAction extends DeckAction {
	protected readonly kind = "newSpace";
}

@action({ UUID: `${PLUGIN_UUID}.command` })
export class CommandAction extends DeckAction {
	protected readonly kind = "command";
}

@action({ UUID: `${PLUGIN_UUID}.text` })
export class TextAction extends DeckAction {
	protected readonly kind = "text";
}

@action({ UUID: `${PLUGIN_UUID}.keys` })
export class KeysAction extends DeckAction {
	protected readonly kind = "keys";
}

@action({ UUID: `${PLUGIN_UUID}.cycle` })
export class CycleAction extends DeckAction {
	protected readonly kind = "cycle";
}

@action({ UUID: `${PLUGIN_UUID}.newtab` })
export class NewTabAction extends DeckAction {
	protected readonly kind = "newtab";
}
