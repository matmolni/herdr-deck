import streamDeck from "@elgato/streamdeck";

import {
	AgentAction,
	BackAction,
	CommandAction,
	CycleAction,
	KeysAction,
	NewSpaceAction,
	NewTabAction,
	OpenDeckAction,
	ScopeAction,
	SummaryAction,
	TextAction,
} from "./actions";
import { Bridge } from "./bridge";
import { DeckController } from "./controller";

type GlobalSettings = { scope?: string };

const log = {
	error: (message: string) => streamDeck.logger.error(message),
	info: (message: string) => streamDeck.logger.info(message),
};

const controller = new DeckController({
	bridge: new Bridge({ log: log.info }),
	log,
	switchProfile: (deviceId, profile) => streamDeck.profiles.switchToProfile(deviceId, profile),
	saveScope: (scope) => {
		streamDeck.settings.setGlobalSettings<GlobalSettings>({ scope }).catch((err) => log.error(`save scope failed: ${err}`));
	},
});

for (const Action of [
	AgentAction,
	SummaryAction,
	ScopeAction,
	OpenDeckAction,
	BackAction,
	NewSpaceAction,
	CommandAction,
	TextAction,
	KeysAction,
	CycleAction,
	NewTabAction,
]) {
	streamDeck.actions.registerAction(new Action(controller));
}

await streamDeck.connect();

const globals = await streamDeck.settings.getGlobalSettings<GlobalSettings>();
controller.setScope(typeof globals.scope === "string" ? globals.scope : "");
