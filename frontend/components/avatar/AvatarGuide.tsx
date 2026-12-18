'use client';

import { useAuth } from '@/context/AuthContext';
import { useAvatar } from '@/context/AvatarContext';
import { useCart } from '@/context/CartContext';
import api from '@/lib/api';
import { Mic, MicOff, Send, ShoppingCart, Square, X } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import axios from 'axios';

const AvatarCanvas = dynamic(() => import('./AvatarCanvas'), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-950">
      <div className="w-8 h-8 border-2 border-primary/40 border-t-primary rounded-full animate-spin" />
    </div>
  ),
});

const FLASK_HOST = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001';

function generateSessionId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

interface SuggestedProduct {
  id: string;
  name: string;
  price: number;
  originalPrice?: number;
  imageUrl?: string;
  image_url?: string;
  brand?: string;
  rating?: number;
  isOnSale?: boolean;
  salePercentage?: number;
  inStock?: boolean;
}

export default function AvatarGuide() {
  const router = useRouter();
  const { user } = useAuth();
  const { setCartItem, cartCount } = useCart();
  const { isOpen, toggleAvatar, closeAvatar } = useAvatar();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [sessionId] = useState(() => generateSessionId());

  // Text shown below avatar — only reveals when audio actually starts playing
  const [displayText, setDisplayText] = useState("Hi! I'm Ayra — Mission for today?");
  const pendingTextRef = useRef('');

  // Product cards returned by the backend
  const [products, setProducts] = useState<SuggestedProduct[]>([]);

  // Avatar TTS state
  const [speak, setSpeak] = useState(false);
  const [speakText, setSpeakText] = useState('');
  const [selectedVoice, setSelectedVoice] = useState('en-US-JennyNeural');
  const [audioSrc, setAudioSrc] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Voice input
  const [listening, setListening] = useState(false);
  const [speechLang, setSpeechLang] = useState<'ur-PK' | 'en-US'>('en-US');
  const recognitionRef = useRef<any>(null);

  // Greet when panel opens
  useEffect(() => {
    if (!isOpen) return;
    const greeting = "Hi! I'm Ayra — Mission for today?";
    setDisplayText(greeting);
    triggerSpeak(greeting, 'en-US-JennyNeural');
  }, [isOpen]); // eslint-disable-line

  // Interrupt: stop both browser speech and any Azure audio
  const interrupt = useCallback(() => {
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }
    setAudioSrc(null);
    setSpeak(false);
    setPlaying(false);
  }, []);

  // Strip emojis so TTS doesn't read them aloud ("folded hands", "mobile phone" etc.)
  const stripEmojis = (text: string) =>
    text.replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '').replace(/\s{2,}/g, ' ').trim();

  // Reset speak false → true so effect always re-fires for new messages
  const triggerSpeak = (text: string, voice: string) => {
    const ttsText = stripEmojis(text);
    pendingTextRef.current = ttsText;
    setSpeak(false);
    setSpeakText(ttsText);
    setSelectedVoice(voice);
    requestAnimationFrame(() => setSpeak(true));
  };

  const handleSetAudioSource = (src: string | null) => {
    setAudioSrc(src);
    // '__browser__' = browser Web Speech started — just mark as playing (no <audio> element)
    if (src === '__browser__') setPlaying(true);
    else if (!src) setPlaying(false);
  };

  const sendMessage = useCallback(async (msg: string) => {
    if (!msg.trim() || loading) return;
    setInput('');
    setLoading(true);
    setProducts([]);

    try {
      const res = await axios.post(`${FLASK_HOST}/api/chat/message`, {
        message: msg,
        session_id: sessionId,
        user_id: user?.id ?? null,
      });

      if (res.data.success) {
        const { answer, action, suggested_products, lang } = res.data.response;

        if (suggested_products?.length > 0) setProducts(suggested_products);

        // Auto-pick voice and speech-rec lang from server-detected language
        const voice = lang === 'urdu' ? 'ur-PK-UzmaNeural' : 'en-US-JennyNeural';
        setSpeechLang(lang === 'urdu' ? 'ur-PK' : 'en-US');

        // Show text immediately — don't wait for TTS audio to be ready
        setDisplayText(answer);
        triggerSpeak(answer, voice);

        // Handle actions — gate destructive actions behind auth
        if (action) {
          switch (action.type) {
            case 'navigate_products': {
              const dest = action.category
                ? `/products?category=${encodeURIComponent(action.category)}`
                : '/products';
              router.push(dest);
              break;
            }
            case 'navigate_product':
              // Short delay so product card renders before navigation
              setTimeout(() => router.push(`/products/${action.product_id}`), 900);
              break;
            case 'navigate_page': {
              // For checkout: only auto-add if cart is currently empty
              if (action.path === '/checkout') {
                if (!user) { toast.error('Please log in to checkout.'); }
                else if (cartCount === 0) {
                  const toAdd = products[0];
                  if (toAdd) {
                    await setCartItem(toAdd.id, toAdd.name, 1).catch(() => {});
                    toast.success(`${toAdd.name} added to cart!`);
                  }
                }
              }
              router.push(action.path);
              break;
            }
            case 'view_cart':     router.push('/cart');     break;
            case 'view_wishlist': router.push('/wishlist'); break;
            case 'checkout': {
              if (!user) { toast.error('Please log in to checkout.'); }
              else if (cartCount === 0) {
                // Only auto-add if cart is empty — don't duplicate items already added
                const toAdd = products[0];
                if (toAdd) {
                  await setCartItem(toAdd.id, toAdd.name, 1).catch(() => {});
                  toast.success(`${toAdd.name} added to cart!`);
                }
              }
              router.push('/checkout');
              break;
            }
            case 'add_to_cart':
              if (!user) { toast.error('Please log in to add items to cart.'); break; }
              // Always set exact quantity — defaults to 1 if user didn't specify
              await setCartItem(action.product_id, action.product_name, action.quantity ?? 1).catch(() => {});
              // Stay on checkout if already there; otherwise go to cart
              if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/checkout')) {
                router.push('/cart');
              }
              break;
            case 'add_to_wishlist':
              router.push('/wishlist');
              break;
          }
        }
      }
    } catch {
      const err = "Sorry, I'm having trouble connecting. Please try again.";
      setDisplayText(err);
      setSpeak(false);
    } finally {
      setLoading(false);
    }
  }, [loading, sessionId, user, router, setCartItem]); // eslint-disable-line

  const toggleListening = useCallback(() => {
    // If already listening, stop it
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) { toast.error('Voice input not supported in this browser.'); return; }

    // Stop any TTS playing — mic would otherwise pick up avatar's own voice
    interrupt();

    const rec = new SR();
    rec.lang = speechLang;
    rec.interimResults = true;   // show live transcript as user speaks
    rec.continuous = false;       // auto-stop after one utterance
    rec.maxAlternatives = 1;

    rec.onresult = (e: any) => {
      let interim = '';
      let final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t;
        else interim += t;
      }
      // Show live transcript in input while speaking
      setInput(final || interim);
      // Auto-send when recognition is confident — same path as typing + Enter
      if (final) {
        sendMessage(final);
      }
    };

    rec.onerror = (e: any) => {
      setListening(false);
      if (e.error !== 'aborted' && e.error !== 'no-speech') {
        toast.error('Mic error: ' + e.error);
      }
    };

    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  }, [listening, speechLang, interrupt, sendMessage]);

  const hasProducts = products.length > 0;
  const canvasHeight = hasProducts ? 175 : 310;

  return (
    <>
      {/* ── Floating trigger ────────────────────────────────────────────── */}
      <button
        onClick={toggleAvatar}
        className="fixed bottom-20 sm:bottom-6 right-4 sm:right-6 z-50 w-14 h-14 sm:w-16 sm:h-16 rounded-full shadow-2xl flex items-center justify-center hover:scale-110 transition-all duration-200 overflow-hidden border-2 border-primary/50"
        style={{ background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 50%, #a855f7 100%)' }}
        title="Ask Ayra"
      >
        {isOpen ? (
          <X className="w-6 h-6 text-white" />
        ) : (
          /* Avatar icon — matches the 3D avatar: dark bun, warm skin, dark eyes, white top */
          <svg viewBox="0 0 64 64" className="w-12 h-12" fill="none">
            {/* White top / shoulders */}
            <ellipse cx="32" cy="62" rx="20" ry="9" fill="#e8e8e8" />
            {/* Neck */}
            <rect x="28" y="51" width="8" height="9" rx="2" fill="#DEBA96" />
            {/* Hair — dark back layer wider than face */}
            <ellipse cx="32" cy="25" rx="17" ry="19" fill="#0d0806" />
            {/* Face on top of hair */}
            <ellipse cx="32" cy="33" rx="13" ry="15" fill="#DEBA96" />
            {/* Ears */}
            <ellipse cx="19.5" cy="34" rx="2.2" ry="3" fill="#DEBA96" />
            <ellipse cx="44.5" cy="34" rx="2.2" ry="3" fill="#DEBA96" />
            {/* Hair bun on top */}
            <circle cx="32" cy="11" r="8" fill="#0d0806" />
            <ellipse cx="32" cy="18" rx="10" ry="5" fill="#0d0806" />
            {/* Hair side wisps in front */}
            <path d="M19 24 Q17 32 19 42" stroke="#0d0806" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            <path d="M45 24 Q47 32 45 42" stroke="#0d0806" strokeWidth="3.5" strokeLinecap="round" fill="none" />
            {/* Eyebrows */}
            <path d="M22 27 Q25.5 24.5 29 26.5" stroke="#0d0806" strokeWidth="1.6" strokeLinecap="round" fill="none" />
            <path d="M35 26.5 Q38.5 24.5 42 27" stroke="#0d0806" strokeWidth="1.6" strokeLinecap="round" fill="none" />
            {/* Eyes */}
            <ellipse cx="26" cy="31.5" rx="3.8" ry="3.2" fill="#2b1507" />
            <ellipse cx="38" cy="31.5" rx="3.8" ry="3.2" fill="#2b1507" />
            <circle cx="27.2" cy="30.2" r="1.1" fill="white" />
            <circle cx="39.2" cy="30.2" r="1.1" fill="white" />
            {/* Nose — subtle */}
            <path d="M30.5 37.5 Q32 39.5 33.5 37.5" stroke="#b8784a" strokeWidth="1" strokeLinecap="round" fill="none" />
            {/* Rosy cheeks */}
            <ellipse cx="21" cy="37" rx="3.5" ry="2" fill="#f4a0b0" opacity="0.35" />
            <ellipse cx="43" cy="37" rx="3.5" ry="2" fill="#f4a0b0" opacity="0.35" />
            {/* Lips */}
            <path d="M26.5 43 Q29 40.5 32 41.5 Q35 40.5 37.5 43" stroke="#c06858" strokeWidth="1.4" strokeLinecap="round" fill="none" />
            <path d="M26.5 43 Q29 46 32 45 Q35 46 37.5 43" stroke="#c06858" strokeWidth="1.4" strokeLinecap="round" fill="#e8a898" fillOpacity="0.5" />
          </svg>
        )}
      </button>

      {/* ── Avatar panel ─────────────────────────────────────────────────── */}
      {isOpen && (
        <div
          className="fixed z-50 flex flex-col bg-background border border-border shadow-2xl overflow-hidden transition-all duration-300
            bottom-0 left-0 right-0 rounded-t-2xl
            sm:bottom-24 sm:left-auto sm:right-6 sm:w-[400px] sm:rounded-2xl"
          style={{ height: 'min(90vh, 620px)' }}
        >
          {/* Header */}
          <div className="flex items-center gap-2 px-4 py-2.5 border-b bg-muted/40 flex-shrink-0">
            <span className={`w-2 h-2 rounded-full bg-green-400 ${playing ? 'animate-pulse' : ''}`} />
            <span className="font-semibold text-sm">Ayra — AI Guide</span>
            {!user && (
              <span className="ml-auto mr-2 text-[10px] text-amber-500 font-medium">Login for full features</span>
            )}
            <button
              className={`${user ? 'ml-auto' : ''} text-muted-foreground hover:text-foreground`}
              onClick={closeAvatar}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 3-D avatar */}
          <div className="relative bg-slate-950 flex-shrink-0 transition-all duration-300" style={{ height: canvasHeight }}>
            <AvatarCanvas
              speak={speak}
              setSpeak={setSpeak}
              speakText={speakText}
              voice={selectedVoice}
              setAudioSource={handleSetAudioSource}
              playing={playing}
            />

            {/* Interrupt button — only visible while speaking */}
            {(playing || speak) && (
              <button
                onClick={interrupt}
                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/50 hover:bg-black/80 flex items-center justify-center text-white transition-colors"
                title="Stop speaking"
              >
                <Square className="w-3 h-3 fill-current" />
              </button>
            )}

            {/* Speaking waveform */}
            {(playing || speak) && (
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex items-end gap-[3px] pointer-events-none">
                {[4, 7, 11, 8, 14, 9, 12, 7, 10, 6, 13, 8, 5].map((h, i) => (
                  <span
                    key={i}
                    className="w-[3px] rounded-full bg-primary/80"
                    style={{
                      height: h * 2,
                      animation: 'avatarBar 0.85s ease-in-out infinite alternate',
                      animationDelay: `${i * 0.065}s`,
                    }}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Product cards — only shown when products returned */}
          {hasProducts && (
            <div className="flex-shrink-0 border-t bg-muted/5" style={{ height: 185 }}>
              <div className="flex gap-2.5 px-3 py-2.5 overflow-x-auto h-full items-center">
                {products.map((p) => {
                  const img = p.imageUrl || p.image_url;
                  return (
                    <div
                      key={p.id}
                      className="group flex-shrink-0 w-[148px] bg-background border border-border rounded-xl overflow-hidden cursor-pointer hover:border-primary/60 hover:shadow-lg transition-all duration-200"
                      onClick={() => router.push(`/products/${p.id}`)}
                    >
                      {/* Image */}
                      <div className="h-[76px] bg-muted/40 flex items-center justify-center overflow-hidden relative">
                        {img ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={img}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="object-cover w-full h-full group-hover:scale-105 transition-transform duration-200"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                              const fallback = e.currentTarget.nextElementSibling as HTMLElement;
                              if (fallback) fallback.style.display = 'flex';
                            }}
                          />
                        ) : null}
                        <span className="text-3xl absolute inset-0 flex items-center justify-center" style={{ display: img ? 'none' : 'flex' }}>📦</span>
                        {p.isOnSale && p.salePercentage && (
                          <span className="absolute top-1 left-1 bg-red-500 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow">
                            -{p.salePercentage}%
                          </span>
                        )}
                        {p.inStock === false && (
                          <span className="absolute top-1 right-1 bg-gray-600 text-white text-[8px] font-bold px-1 py-0.5 rounded-full">
                            sold out
                          </span>
                        )}
                      </div>
                      {/* Info */}
                      <div className="px-2 pt-1.5 pb-1 space-y-0.5">
                        {p.brand && (
                          <p className="text-[9px] font-bold text-primary uppercase tracking-wide truncate">{p.brand}</p>
                        )}
                        <p className="text-[10px] font-semibold text-foreground leading-tight line-clamp-2 min-h-[2rem]">{p.name}</p>
                        <div className="flex items-baseline gap-1.5 flex-wrap">
                          <span className="text-[11px] text-primary font-bold">
                            Rs {Math.round(p.price).toLocaleString('en-US')}
                          </span>
                          {p.originalPrice && p.originalPrice > p.price && (
                            <span className="text-[9px] text-muted-foreground line-through">
                              Rs {Math.round(p.originalPrice).toLocaleString('en-US')}
                            </span>
                          )}
                        </div>
                      </div>
                      {/* Add to Cart */}
                      <div className="px-2 pb-2">
                        {user ? (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (p.inStock === false) return;
                              setCartItem(p.id, p.name, 1).catch(() => {});
                              toast.success(`${p.name} added!`);
                            }}
                            disabled={p.inStock === false}
                            className="w-full flex items-center justify-center gap-1 py-1 rounded-lg bg-primary text-primary-foreground text-[10px] font-semibold hover:bg-primary/90 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <ShoppingCart className="w-3 h-3" />
                            {p.inStock === false ? 'Out of Stock' : 'Add to Cart'}
                          </button>
                        ) : (
                          <button
                            onClick={(e) => { e.stopPropagation(); router.push('/login'); }}
                            className="w-full py-1 rounded-lg border border-primary/40 text-primary text-[10px] font-medium hover:bg-primary/10 transition-colors"
                          >
                            Login to Buy
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Response text — appears in sync with audio, NOT before */}
          <div
            className="px-4 py-2 border-t bg-muted/10 flex-shrink-0 flex items-start"
            style={{ minHeight: 60, maxHeight: 110, overflowY: 'auto' }}
          >
            {loading ? (
              <div className="flex gap-1 items-center mt-1">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-1.5 h-1.5 rounded-full bg-muted-foreground animate-bounce"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </div>
            ) : (
              <p className="text-xs leading-relaxed text-foreground line-clamp-5">{displayText}</p>
            )}
          </div>

          {/* Input row */}
          <div className="border-t px-3 py-2.5 flex items-center gap-2 flex-shrink-0 bg-background">
            <input
              type="text"
              className="flex-1 bg-muted rounded-full px-3 py-1.5 text-sm outline-none placeholder:text-muted-foreground"
              placeholder={user ? 'Ask Ayra anything…' : 'Ask me about products…'}
              value={input}
              onChange={e => {
                const val = e.target.value;
                setInput(val);
                // Urdu script detected → switch mic to Urdu; otherwise English
                setSpeechLang(/[؀-ۿ]/.test(val) ? 'ur-PK' : 'en-US');
              }}
              onKeyDown={e => { if (e.key === 'Enter') sendMessage(input); }}
              disabled={loading}
            />

            <button
              onClick={toggleListening}
              title={listening ? 'Stop listening' : 'Speak to Ayra'}
              className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-colors ${
                listening ? 'bg-red-500 text-white animate-pulse' : 'bg-muted text-muted-foreground hover:text-foreground'
              }`}
            >
              {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            </button>

            <button
              onClick={() => sendMessage(input)}
              disabled={loading || !input.trim()}
              className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center flex-shrink-0 disabled:opacity-40"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Audio — only for Azure fallback (when browser speech is blocked) */}
      {audioSrc && audioSrc.startsWith('http') && (
        <audio
          ref={audioRef}
          src={audioSrc}
          autoPlay
          onPlay={() => setPlaying(true)}
          onEnded={() => { setAudioSrc(null); setSpeak(false); setPlaying(false); }}
          onError={() => { setAudioSrc(null); setSpeak(false); setPlaying(false); }}
          style={{ display: 'none' }}
        />
      )}

      <style>{`
        @keyframes avatarBar {
          from { transform: scaleY(0.25); opacity: 0.45; }
          to   { transform: scaleY(1.0);  opacity: 1.0; }
        }
      `}</style>
    </>
  );
}
