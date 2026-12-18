# Ayra | Talking Avatar for E-commerce

Ayra is an in-store shopping guide that speaks its replies and can show relevant products. This is a source extract of the storefront integration from Hussain Ali's project, rather than a standalone copy of the shop.

## What shoppers see

Ayra gives shoppers a way to ask for a product in their own words instead of starting with category filters. The storefront keeps regular browsing and checkout available, so customers can switch between asking Ayra and using the page controls.

### 1. Open Ask Ayra from the storefront

The home page has an **Ask Ayra** button and a floating avatar launcher. Shoppers can type a request or use the microphone in a supported browser.

![Storefront home with the Ask Ayra button and floating avatar launcher](docs/screenshots/storefront-home.png)

### 2. Ask for a product and open a result

A shopper could ask, “Show me laptops.” Ayra can reply aloud in English or Urdu and show suggested products. Shoppers can open a product page or keep browsing the catalog using the usual category and filter controls. The screenshot below shows the catalog with the launcher still available; it is not a recording of a chat response.

![Product catalog with category filters and the Ayra launcher](docs/screenshots/product-catalog.png)

### 3. Review the cart

The original storefront provides a regular cart and order summary. In the avatar integration, supported actions can route shoppers to their cart or checkout; the screenshot shows where they review quantities and totals before continuing.

![Shopping cart and order summary in the original storefront](docs/screenshots/shopping-cart.png)

<details>
<summary>See the avatar shown in the FYP presentation</summary>

<img alt="Ayra character portrait from the project presentation" src="docs/screenshots/ayra-avatar-presentation.png" width="240">

This is the presentation portrait, not a screenshot of the open chat panel.

</details>

The storefront screenshots are from the *AI-Driven Virtual StoreFront* FYP report. Only selected UI images and the presentation portrait are included here; the original report and slide deck are not published.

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
