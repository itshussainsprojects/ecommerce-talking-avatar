# Ayra | Talking Avatar for E-commerce

Ayra is an in-store shopping guide that speaks its replies and can show relevant products. This is a source extract of the storefront integration from Hussain Ali's project, rather than a standalone copy of the shop.

## What the integration does

- Mounts a client-side avatar panel in the Next.js storefront and loads the Three.js renderer on demand.
- Accepts typed messages and microphone input where browser speech recognition is supported. The guide can select Urdu or English speech based on the chat response.
- Shows product cards returned by the catalog/chat service and routes shoppers to products, the cart, or checkout.
- Converts speech-service viseme blend shapes into Three.js animation tracks for lip sync. Browser speech is a fallback when service audio is unavailable; it does not supply the same viseme timeline.
- Lets the shopper stop playback and continue the conversation.

## Source map

| Path | Purpose |
| --- | --- |
| frontend/components/avatar/AvatarGuide.tsx | Chat panel, language selection, product cards, and shop navigation |
| frontend/components/avatar/AvatarCanvas.tsx | Three.js scene, model and idle motion, audio and lip sync |
| frontend/components/avatar/AvatarLoader.tsx | Lazy mounting and error boundary |
| frontend/context/AvatarContext.tsx | Shared open and close state |
| frontend/lib/avatarConverter.ts | Blend-shape frames to animation clips |

Flow: typed or spoken input → storefront chat → text and product suggestions → speech audio and blend shapes → animated reply.

## Integrating into a storefront

The extract expects a Next.js app with the original styling and compatible auth, cart, and API adapters. Wrap the avatar in its provider and mount the loader in the store layout. Configure **NEXT_PUBLIC_API_URL** for the chat API and **NEXT_PUBLIC_TTS_URL** for the speech service. Keep service credentials server-side. The chat route returns an answer and optional language, product suggestions, and storefront actions; the speech route accepts text and voice and returns an audio filename and optional blend data. Add assets you have permission to redistribute under the paths used by the renderer. The storefront, speech-server source, original model and textures, generated audio, and store/customer data are not bundled. This is a portfolio source release, not a hosted demo.

## AR/VR scope

AR/VR was reported for the broader project. The recovered storefront variant contains browser-based 3D rendering; no WebXR implementation or headset mode was verified in these files. It is not presented as an AR/VR build.

## Credits

Storefront avatar integration: Hussain Ali. Upstream references include [tomlin7/ecommerce-chatbot](https://github.com/tomlin7/ecommerce-chatbot) and [Vaibhav Khating's promt3d](https://github.com/vaibhav1663/promt3d). Their MIT notices are preserved in the licenses directory.
