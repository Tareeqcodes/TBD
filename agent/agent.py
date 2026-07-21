"""Reflex Learn — live rehearsal agent (LiveKit Agents worker).

The AI conversation partner for the real-time voice rehearsal. It joins each
rehearsal room, reads the participant's metadata (scenario + language, set by the analyze-rep
function's `mint_live_token` action), plays the matching persona, and runs the
low-latency loop:

    Silero VAD  →  Deepgram STT  →  Anthropic Claude Haiku  →  Cartesia Sonic TTS

Each provider is a one-line swap below — the app never knows which is in play,
exactly like the file-based voice seam (services/speech.ts) on the client.

Run:
    python agent.py dev        # connect to LiveKit, wait for rooms
Deploy: LiveKit Cloud agents, or any always-on host. See README.md.
"""

import json
import logging
import os

from dotenv import load_dotenv
from livekit.agents import Agent, AgentSession, JobContext, WorkerOptions, cli
from livekit.plugins import anthropic, cartesia, deepgram, silero

from personas import get_persona

load_dotenv(".env")
logger = logging.getLogger("reflex-agent")

# Fast LLM tier for the partner's replies (keeps turn latency low). Swap for any
# other provider's plugin here without touching the app.
LLM_MODEL = os.environ.get("AGENT_LLM_MODEL", "claude-haiku-4-5-20251001")
# Cartesia's low-latency voice model.
TTS_MODEL = os.environ.get("CARTESIA_TTS_MODEL", "sonic-2")


def _voice_for(language: str) -> str:
    if language == "es":
        return os.environ.get("SPANISH_VOICE_ID", "")
    return os.environ.get("ENGLISH_VOICE_ID", "")


async def entrypoint(ctx: JobContext):
    await ctx.connect()
    logger.info("agent joined room %s", ctx.room.name)

    # The human joins with metadata {scenario, language} minted by mint_live_token.
    participant = await ctx.wait_for_participant()
    try:
        meta = json.loads(participant.metadata or "{}")
    except (ValueError, TypeError):
        meta = {}
    scenario = str(meta.get("scenario", ""))
    language = "es" if meta.get("language") == "es" else "en"
    persona = get_persona(scenario)
    logger.info("persona=%s language=%s", persona["name"], language)

    session = AgentSession(
        vad=silero.VAD.load(),
        stt=deepgram.STT(model="nova-3", language=language),
        llm=anthropic.LLM(model=LLM_MODEL),
        tts=cartesia.TTS(model=TTS_MODEL, voice=_voice_for(language)),
    )

    await session.start(
        room=ctx.room,
        agent=Agent(instructions=persona["system_prompt"]),
    )

    # Hero personas have a hand-written opening; for generic (custom) situations
    # let the LLM open in character so the greeting fits the specific scenario.
    if persona.get("is_hero"):
        await session.say(persona["opening_line"][language], allow_interruptions=True)
    else:
        await session.generate_reply(
            instructions=(
                "Open the conversation: greet the user briefly and naturally, in "
                "character as the other person in this situation. One or two sentences."
            )
        )


if __name__ == "__main__":
    # No agent_name → automatic dispatch: the worker joins every new room in the
    # project (fine for a single-app LiveKit project). Set an agent_name + use
    # explicit dispatch if this project ever hosts other room types.
    cli.run_app(WorkerOptions(entrypoint_fnc=entrypoint))
