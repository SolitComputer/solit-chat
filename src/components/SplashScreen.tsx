"use client";
import { useEffect, useState } from "react";
import { SOLIT_LOGO } from "@/lib/logo";

/**
 * Loading screen branded (web) — muncul pas app dibuka, lalu fade+zoom ke app.
 * Nyambung mulus dari splash native: background & logo sama, tinggal "dihidupin"
 * dengan shimmer, glow napas, ring, dan progress bar. Full web → auto-update.
 */
export default function SplashScreen() {
  const [hide, setHide] = useState(false);
  const [gone, setGone] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setHide(true), 2100); // tampil penuh ~2.1s
    const t2 = setTimeout(() => setGone(true), 2650); // unmount setelah fade
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (gone) return null;

  const maskStyle = {
    WebkitMaskImage: `url(${SOLIT_LOGO})`,
    maskImage: `url(${SOLIT_LOGO})`,
    WebkitMaskSize: "contain",
    maskSize: "contain",
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
    WebkitMaskPosition: "center",
    maskPosition: "center",
  } as const;

  return (
    <div className={`scs-root${hide ? " scs-hide" : ""}`} aria-hidden="true">
      <style>{`
        .scs-root{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;
          align-items:center;justify-content:center;opacity:1;transform:scale(1);
          transition:opacity .5s ease, transform .5s ease;
          font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;
          background:
            radial-gradient(760px 440px at 50% 38%,rgba(34,211,238,.26),transparent 60%),
            radial-gradient(620px 420px at 50% 120%,rgba(14,116,144,.55),transparent 70%),
            linear-gradient(180deg,#0a1017 0%,#0b2630 100%);}
        .scs-hide{opacity:0;transform:scale(1.06);pointer-events:none}

        /* glow napas di belakang logo */
        .scs-glow{position:absolute;top:calc(50% - 40px);left:50%;width:360px;height:360px;
          transform:translate(-50%,-50%);border-radius:50%;
          background:radial-gradient(circle,rgba(34,211,238,.28),transparent 62%);
          animation:scs-breathe 3s ease-in-out infinite}
        @keyframes scs-breathe{0%,100%{opacity:.55;transform:translate(-50%,-50%) scale(.92)}
          50%{opacity:1;transform:translate(-50%,-50%) scale(1.08)}}

        /* ring menyebar */
        .scs-ring{position:absolute;top:calc(50% - 40px);left:50%;width:150px;height:150px;border-radius:50%;
          border:1.5px solid rgba(34,211,238,.5);transform:translate(-50%,-50%) scale(.6);opacity:0;
          animation:scs-ring 2.8s ease-out infinite}
        .scs-ring.d2{animation-delay:.95s}
        .scs-ring.d3{animation-delay:1.9s}
        @keyframes scs-ring{0%{transform:translate(-50%,-50%) scale(.55);opacity:.75}
          70%{opacity:0}100%{transform:translate(-50%,-50%) scale(1.85);opacity:0}}

        /* logo + shimmer */
        .scs-logowrap{position:relative;width:124px;height:124px;
          filter:drop-shadow(0 18px 34px rgba(6,182,212,.5));
          opacity:0;transform:scale(.9);animation:scs-in .7s cubic-bezier(.2,.9,.3,1.2) .05s forwards, scs-float 3.4s ease-in-out 1s infinite}
        @keyframes scs-in{to{opacity:1;transform:scale(1)}}
        @keyframes scs-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-7px)}}
        .scs-logo{width:100%;height:100%;object-fit:contain;display:block}
        .scs-shine{position:absolute;inset:0;
          background:linear-gradient(115deg,transparent 35%,rgba(255,255,255,.65) 50%,transparent 65%);
          background-size:260% 100%;background-position:180% 0;
          animation:scs-sweep 2.4s ease-in-out .7s infinite}
        @keyframes scs-sweep{0%{background-position:180% 0}60%,100%{background-position:-80% 0}}

        .scs-word{margin-top:30px;font-size:31px;font-weight:800;letter-spacing:-.02em;color:#fff;
          opacity:0;transform:translateY(10px);animation:scs-up .7s ease .45s forwards}
        .scs-word b{color:#2dd4ef;font-weight:800}
        .scs-tag{margin-top:9px;font-size:12.5px;color:#9fd6e3;letter-spacing:.015em;
          opacity:0;transform:translateY(10px);animation:scs-up .7s ease .66s forwards}
        @keyframes scs-up{to{opacity:1;transform:translateY(0)}}

        /* progress bar */
        .scs-bar{position:absolute;bottom:64px;width:130px;height:4px;border-radius:999px;
          background:rgba(255,255,255,.12);overflow:hidden;opacity:0;animation:scs-fade .5s ease .9s forwards}
        .scs-bar i{position:absolute;left:0;top:0;height:100%;width:40%;border-radius:999px;
          background:linear-gradient(90deg,#0891b2,#22d3ee);animation:scs-load 1.25s ease-in-out .9s infinite}
        @keyframes scs-load{0%{left:-45%}100%{left:105%}}
        @keyframes scs-fade{to{opacity:1}}
        .scs-foot{position:absolute;bottom:34px;font-size:10.5px;letter-spacing:.08em;color:#5f8794;
          opacity:0;animation:scs-fade .6s ease 1.1s forwards}

        @media (prefers-reduced-motion:reduce){.scs-root *{animation:none!important}
          .scs-logowrap,.scs-word,.scs-tag,.scs-bar,.scs-foot{opacity:1!important;transform:none!important}
          .scs-shine{display:none}}
      `}</style>

      <div className="scs-glow" />
      <span className="scs-ring" />
      <span className="scs-ring d2" />
      <span className="scs-ring d3" />

      <div className="scs-logowrap">
        <img className="scs-logo" src={SOLIT_LOGO} alt="Solit Chat" />
        <div className="scs-shine" style={maskStyle} />
      </div>

      <div className="scs-word">
        Solit <b>Chat</b>
      </div>
      <div className="scs-tag">Chat internal tim Solit 03</div>

      <div className="scs-bar">
        <i />
      </div>
      <div className="scs-foot">POWERED BY SOLIT 03</div>
    </div>
  );
}