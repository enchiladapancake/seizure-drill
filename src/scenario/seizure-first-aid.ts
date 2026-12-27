import type { ActionPlan, ScenarioDefinition } from "../contracts";
import { SEIZURE_PROTOCOL } from "./protocol";

/** Quotes the CDC page listed in the protocol sources. */
export const PLAN_LIMIT_NOTE =
  "Later times are not offered. The CDC lists “The seizure lasts longer than 5 minutes” as a reason to call 911.";

/** Scripted for teaching. A short seizure stops before the plan would call for help. */
const shortSeizure = ({ callAfterMin }: ActionPlan) =>
  callAfterMin ? Math.min(120, callAfterMin * 60 - 30) : 120;

export const SEIZURE_SCENARIO: ScenarioDefinition = {
  id: "convulsive-seizure-at-home",
  version: "2.0.0",
  protocol: { id: SEIZURE_PROTOCOL.id, version: SEIZURE_PROTOCOL.version },
  title: "A seizure in the living room",
  summary:
    "Alex, an adult, is chatting with you when a seizure starts. Decide what to do from the first seconds until Alex is alert again.",
  storylines: [
    {
      id: "prolonged",
      title: "Known epilepsy, long seizure",
      description:
        "Alex has epilepsy. The shaking lasts past the call time in your plan.",
      shakingStopsSec: ({ callAfterMin }) => callAfterMin * 60 + 60,
    },
    {
      id: "brief",
      title: "Known epilepsy, short seizure",
      description: "Alex has epilepsy. The shaking stops within two minutes.",
      shakingStopsSec: shortSeizure,
    },
    {
      id: "first-seizure",
      title: "First seizure",
      description: "Alex has never had a seizure before.",
      shakingStopsSec: () => 120,
    },
  ],
  actions: {
    "timer-start": "Start the timer",
    "timer-stop": "Stop the timer",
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
    "offer-contact": "Offer to call {contact} (simulated)",
  },
  stages: [
    {
      id: "onset",
      title: "The seizure starts",
      openings: [
        {
          when: { storylines: ["first-seizure"] },
          narration:
            "Alex stops mid-sentence, goes stiff, then starts to shake. You know Alex has never had a seizure before.",
        },
        {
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
        "timer-start",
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
        "timer-start",
        "clear-area",
        "call-911",
      ],
      cue: {
        afterChoosing: "side-position",
        evidenceActionId: "back-to-side",
      },
    },
    {
      id: "on-side",
      title: "Alex is on their side",
      when: { chosen: "side-position" },
      openings: [
        { narration: "Alex is lying on their side now and still shaking." },
      ],
      staging: {
        "simulated-person": "Stay on your side and breathe normally.",
        responder: "Keep an arm's length away and describe what you would do.",
      },
      actionIds: [
        "cushion-head",
        "timer-start",
        "loosen-neck",
        "clear-area",
        "call-911",
      ],
    },
    {
      id: "still-shaking",
      title: "Alex is still shaking",
      openings: [
        {
          when: { chosen: "call-911" },
          narration:
            "The shaking has not stopped. In the story, help is on the way.",
        },
        { narration: "The shaking has not stopped." },
      ],
      staging: {
        "simulated-person": "Stay where you are and breathe normally.",
        responder: "Stay nearby and keep an eye on the timer.",
      },
      actionIds: [
        "object-in-mouth",
        "timer-start",
        "stay",
        "call-911",
        "hold-still",
      ],
      endsWithShaking: true,
    },
    {
      id: "recovery",
      title: "The shaking stops",
      openings: [
        {
          narration:
            "The shaking has stopped. Alex is breathing, drowsy and confused.",
        },
      ],
      staging: {
        "simulated-person": "Rest on your side with your eyes open.",
        responder: "Stay nearby and talk calmly.",
      },
      actionIds: [
        "timer-stop",
        "offer-water",
        "stay-until-alert",
        "leave",
        "call-911",
      ],
    },
    {
      id: "alert",
      title: "Alex is alert again",
      openings: [
        {
          narration:
            "A little later, Alex knows where they are and can answer you. They ask what happened.",
        },
      ],
      staging: {
        "simulated-person": "Sit up when you are ready.",
        responder: "Give Alex space to sit up unaided.",
      },
      actionIds: ["timer-stop", "sit-safely", "explain", "offer-contact"],
    },
  ],
};
