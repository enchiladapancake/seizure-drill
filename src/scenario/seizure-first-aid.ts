import type { ScenarioDefinition } from "../contracts";
import { SEIZURE_PROTOCOL } from "./protocol";

export const SEIZURE_SCENARIO: ScenarioDefinition = {
  id: "convulsive-seizure-at-home",
  version: "1.0.0",
  protocol: { id: SEIZURE_PROTOCOL.id, version: SEIZURE_PROTOCOL.version },
  title: "A seizure in the living room",
  summary:
    "Alex, an adult, is chatting with you when a seizure starts. Decide what to do from the first seconds until Alex is alert again.",
  storylines: [
    {
      id: "prolonged",
      title: "Known epilepsy, long seizure",
      description: "Alex has epilepsy. This seizure passes five minutes.",
    },
    {
      id: "brief",
      title: "Known epilepsy, short seizure",
      description: "Alex has epilepsy. This seizure stops after two minutes.",
    },
    {
      id: "first-seizure",
      title: "First seizure",
      description: "Alex has never had a seizure before.",
    },
  ],
  actions: {
    "note-time": "Check the clock and start timing",
    "hold-still": "Hold Alex still to stop the shaking",
    stay: "Stay with Alex and keep calm",
    "clear-area": "Move hard and sharp things away",
    leave: "Leave Alex to look for help",
    "call-911": "Call 911 (simulated)",
    "side-position": "Turn Alex gently onto their side",
    "object-in-mouth": "Put something between their teeth",
    "cushion-head": "Put something soft and flat under their head",
    "loosen-neck": "Loosen anything tight around their neck",
    "offer-water": "Give Alex some water",
    "stay-until-alert": "Stay close until Alex is fully alert",
    "sit-safely": "Help Alex sit somewhere safe",
    explain: "Comfort Alex and explain what happened",
    "offer-contact": "Offer to call a friend or family member",
  },
  stages: [
    {
      id: "onset",
      title: "The seizure starts",
      openings: [
        {
          when: { storylines: ["first-seizure"] },
          simulatedSec: 0,
          narration:
            "Alex stops mid-sentence, goes stiff, then starts to shake. You know Alex has never had a seizure before.",
        },
        {
          simulatedSec: 0,
          narration:
            "Alex stops mid-sentence, goes stiff, then starts to shake. You know Alex has epilepsy.",
        },
      ],
      staging: {
        "simulated-person":
          "Settle onto the mat at your own pace and lie on your back. Stay still. Do not act out shaking.",
        responder: "Stay on your feet nearby. Say each choice out loud.",
      },
      actionIds: [
        "note-time",
        "hold-still",
        "stay",
        "clear-area",
        "leave",
        "call-911",
      ],
    },
    {
      id: "position",
      title: "Alex is on the floor",
      openings: [
        {
          simulatedSec: 40,
          narration:
            "Alex is lying on the floor and still shaking. They do not respond to your voice.",
        },
      ],
      staging: {
        "simulated-person":
          "If the responder chooses to turn you, roll onto your side by yourself. Keep your whole body in view.",
        responder:
          "Keep an arm's length away and describe what you would do. Do not push, pull or lift.",
      },
      actionIds: [
        "object-in-mouth",
        "side-position",
        "cushion-head",
        "loosen-neck",
        "hold-still",
        "note-time",
        "clear-area",
        "call-911",
      ],
    },
    {
      id: "five-minutes",
      title: "Five minutes",
      when: { storylines: ["prolonged"] },
      openings: [
        {
          when: { chosen: "call-911" },
          simulatedSec: 300,
          narration:
            "Five minutes have passed and Alex is still shaking. In the story, help is already on the way.",
        },
        {
          simulatedSec: 300,
          narration: "Five minutes have passed and Alex is still shaking.",
        },
      ],
      staging: {
        "simulated-person": "Stay on your side and breathe normally.",
        responder: "Stay nearby. No real call is placed.",
      },
      actionIds: ["stay", "object-in-mouth", "call-911", "hold-still"],
    },
    {
      id: "recovery",
      title: "The shaking stops",
      openings: [
        {
          when: { storylines: ["prolonged"] },
          simulatedSec: 390,
          narration:
            "The shaking has stopped. Alex is breathing, drowsy and confused.",
        },
        {
          simulatedSec: 120,
          narration:
            "After two minutes the shaking stops. Alex is breathing, drowsy and confused.",
        },
      ],
      staging: {
        "simulated-person": "Rest on your side with your eyes open.",
        responder: "Stay nearby and talk calmly.",
      },
      actionIds: ["offer-water", "stay-until-alert", "leave", "call-911"],
    },
    {
      id: "alert",
      title: "Alex is alert again",
      openings: [
        {
          when: { storylines: ["prolonged"] },
          simulatedSec: 780,
          narration:
            "Alex knows where they are and can answer you. They ask what happened.",
        },
        {
          simulatedSec: 420,
          narration:
            "Alex knows where they are and can answer you. They ask what happened.",
        },
      ],
      staging: {
        "simulated-person": "Sit up when you are ready.",
        responder: "Give Alex space to sit up unaided.",
      },
      actionIds: ["sit-safely", "explain", "offer-contact"],
    },
  ],
};
