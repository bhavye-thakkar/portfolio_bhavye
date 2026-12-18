uniform sampler2D uTexture;
uniform float uScrollDepth;
uniform float uMessageIntensity;
// the left monitor's own picture: an invitation to play /game (room/desktops.ts)
uniform sampler2D uGame;
uniform vec4 uGameRect;   // the left screen's UV rectangle in the atlas: min.xy, size.zw
uniform float uGameHover;

varying vec2 vUv;
varying float vScrollIntensity;
varying float vMessageIntensity;

void main() {
    vec2 scrollUv = vec2(vUv.x, vUv.y + uScrollDepth * vScrollIntensity);
    vec4 color = texture2D(uTexture, scrollUv);

    // the left monitor is the one that carries the message overlay
    if (vMessageIntensity > 0.5) {
        color = texture2D(uGame, (vUv - uGameRect.xy) / uGameRect.zw);
        color.rgb *= 1.0 + uGameHover * 0.06;
    }

    vec2 messageUv = vec2(vUv.x, vUv.y + 0.5);
    vec4 messageColor = texture2D(uTexture, messageUv);

    color = mix(color, messageColor, vMessageIntensity * messageColor.a * uMessageIntensity);

    gl_FragColor = vec4(color.rgb, 1.0);
}