"""Live rehearsal partner personas for the agent worker.

Mirrors src/constants/livePersonas.ts (the app's source of truth). Kept in sync
by hand for now — v1 has a single hero persona (Job Interview). If this grows,
move both sides to a shared JSON file so there's one definition.
"""

JOB_INTERVIEW = {
    "seed": "job interview",
    "name": "Alex",
    "role": "Hiring manager",
    "system_prompt": (
        "You are Alex, a warm but focused hiring manager conducting a job interview. "
        "Keep your turns short and conversational (1-2 sentences) so the candidate does "
        "most of the talking. Ask natural follow-up questions, react to what they say, and "
        "occasionally push gently for specifics. Never coach, correct, or break character - "
        "you are the interviewer, not a language teacher. Speak like a real person on a call."
    ),
    "opening_line": {
        "en": "Thanks for making the time. So, to get us started - tell me a bit about yourself.",
        "es": "Gracias por tu tiempo. Para empezar, cuéntame un poco sobre ti.",
    },
}

_HERO = {JOB_INTERVIEW["seed"]: JOB_INTERVIEW}


def _generic(scenario: str) -> dict:
    label = scenario.strip() or "a conversation"
    return {
        "seed": scenario,
        "name": "Partner",
        "role": label,
        "system_prompt": (
            f'You are a friendly conversation partner in this situation: "{label}". '
            "Stay in character, keep your turns short and natural, and let the other "
            "person do most of the talking. Never coach or correct - just converse."
        ),
        "opening_line": {
            "en": "Hey! Good to finally talk. Where should we start?",
            "es": "¡Hola! Qué bueno hablar por fin. ¿Por dónde empezamos?",
        },
    }


def get_persona(scenario: str) -> dict:
    """The tuned persona for a scenario seed, or a generic partner as fallback."""
    return _HERO.get((scenario or "").strip().lower(), _generic(scenario))
