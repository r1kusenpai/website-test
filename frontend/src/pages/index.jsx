import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/ZyntheraContext';
import '../css/main.css';

const SUPABASE_URL      = 'https://npxcaehhdhgajcwfcanh.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5weGNhZWhoZGhnYWpjd2ZjYW5oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg1MDc5NTksImV4cCI6MjA5NDA4Mzk1OX0.Gi0I2miIkcHltmFO3wXw7kC6TzzKOzgHcKL_HNaYLL4';

export default function Index() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { login } = useAuth();
  const navigate = useNavigate();
  const [showPassword, setShowPassword] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      // Query the profiles table by email and password directly
      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/profiles?email=eq.${encodeURIComponent(email)}&password=eq.${encodeURIComponent(password)}&select=*`,
        {
          headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          },
        }
      );

      const data = await res.json();
      console.log('Login response:', data);

      if (!res.ok) {
        setError('Something went wrong. Please try again.');
        return;
      }

      if (!data || data.length === 0) {
        setError('Invalid email or password.');
        return;
      }

      const profile = data[0];

      if (!profile.role) {
        setError('No role assigned to this account. Contact your administrator.');
        return;
      }

      login({ ...profile, name: profile.fname });
      navigate(`/${profile.role}`);

    } catch (err) {
      setError('An unexpected error occurred. Please try again.');
      console.error('Login error:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="zyn-login-root">

      {/* Top-right decorative chevrons */}
      <svg className="zyn-bg-deco" viewBox="0 0 320 320" fill="none" xmlns="http://www.w3.org/2000/svg">
        <polyline points="180,20 280,120 180,220" stroke="#f59e0b" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.55"/>
        <polyline points="220,20 320,120 220,220" stroke="#ec4899" strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.45"/>
        <polyline points="260,20 360,120 260,220" stroke="#cbd5e1" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.3"/>
      </svg>

      <div className="zyn-wrapper">

        {/* ── LEFT PANEL ── */}
        <div className="zyn-left">
          <div className="zyn-brand">
            <div className="zyn-logo-circle">
              <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>
              </svg>
            </div>
            <div className="zyn-brand-text">
              <h1>ZYNTHERA</h1>
              <p>Rehabilitation Management System</p>
            </div>
          </div>

          <div className="zyn-illustration">
            <div className="zyn-deco-bars">
              <div className="zyn-bar bar-1"></div>
              <div className="zyn-bar bar-2"></div>
              <div className="zyn-bar bar-3"></div>
            </div>

            <svg className="zyn-doctor-svg" viewBox="0 0 220 340" fill="none" xmlns="http://www.w3.org/2000/svg">
              <ellipse cx="110" cy="210" rx="88" ry="110" fill="rgba(255,255,255,0.13)"/>
              <rect x="80" y="272" width="24" height="55" rx="12" fill="#1565c0"/>
              <rect x="116" y="272" width="24" height="55" rx="12" fill="#1565c0"/>
              <rect x="58" y="150" width="104" height="132" rx="22" fill="#64b5f6"/>
              <rect x="66" y="150" width="88" height="42" rx="12" fill="#42a5f5"/>
              <rect x="96" y="126" width="28" height="34" rx="8" fill="#ffccbc"/>
              <ellipse cx="110" cy="106" rx="37" ry="40" fill="#ffccbc"/>
              <ellipse cx="110" cy="78" rx="37" ry="20" fill="#64b5f6"/>
              <rect x="73" y="68" width="74" height="18" rx="9" fill="#42a5f5"/>
              <rect x="87" y="105" width="15" height="10" rx="4" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2"/>
              <rect x="108" y="105" width="15" height="10" rx="4" fill="none" stroke="rgba(255,255,255,0.9)" strokeWidth="2"/>
              <line x1="102" y1="110" x2="108" y2="110" stroke="rgba(255,255,255,0.9)" strokeWidth="1.5"/>
              <rect x="20" y="155" width="40" height="20" rx="10" fill="#64b5f6" transform="rotate(22 20 155)"/>
              <rect x="160" y="155" width="40" height="20" rx="10" fill="#64b5f6" transform="rotate(-22 200 155)"/>
              <circle cx="150" cy="192" r="13" fill="none" stroke="#e0e0e0" strokeWidth="3"/>
              <path d="M137 192 Q118 218 136 238" stroke="#e0e0e0" strokeWidth="3" fill="none" strokeLinecap="round"/>
              <circle cx="136" cy="242" r="6" fill="#b0bec5"/>
              <rect x="86" y="172" width="48" height="22" rx="5" fill="white" fillOpacity="0.22"/>
              <line x1="92" y1="180" x2="128" y2="180" stroke="white" strokeWidth="2" strokeOpacity="0.55"/>
              <line x1="92" y1="187" x2="118" y2="187" stroke="white" strokeWidth="1.5" strokeOpacity="0.38"/>
            </svg>
          </div>

          <p className="zyn-copyright">Copyright © 2018, Zynthera - All rights reserved.</p>
        </div>

        {/* ── RIGHT PANEL ── */}
        <div className="zyn-right">

          <div className="zyn-form-card">
            <h2 className="zyn-form-title">Sign In</h2>
            <div className="zyn-title-bar"></div>

            {error && (
              <div className="zyn-error">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="12" cy="12" r="10"/>
                  <line x1="12" y1="8" x2="12" y2="12"/>
                  <line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                {error}
              </div>
            )}

            <form onSubmit={handleLogin}>
              <div className="zyn-field">
                <label htmlFor="email">Email Address</label>
                <input
                  id="email"
                  type="email"
                  placeholder="Enter your email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="zyn-field">
                <label htmlFor="password">Password</label>
                
                {/* 1. Added a wrapper div just for the input and button to fix positioning */}
                <div style={{ position: 'relative', width: '100%' }}>
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    placeholder="Enter your password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    style={{ width: '100%', boxSizing: 'border-box' }}
                  />
                  
                  <button
                    type="button"
                    className="zyn-show-password-btn"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {/* 2. Swapped the eye and eye-slash icons here */}
                    <i className={showPassword ? "fas fa-eye" : "fas fa-eye-slash"}></i>
                  </button>
                </div>
              </div>

              <button type="submit" className="zyn-submit-btn" disabled={loading}>
                {loading
                  ? <><div className="zyn-spinner"></div>Signing in...</>
                  : 'Sign In'
                }
              </button>
            </form>

            <div className="zyn-forgot">
              <a href="#">Forgot Password?</a>
            </div>
          </div>

          <div className="zyn-social">
            <a href="#" aria-label="LinkedIn"><i className="fab fa-linkedin-in"></i></a>
            <a href="#" aria-label="Instagram"><i className="fab fa-instagram"></i></a>
            <a href="#" aria-label="Facebook"><i className="fab fa-facebook-f"></i></a>
            <a href="#" aria-label="Twitter"><i className="fab fa-twitter"></i></a>
            <a href="#" aria-label="Favourites"><i className="far fa-heart"></i></a>
          </div>

          <div className="zyn-contact">
            <span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.58 3.49 2 2 0 0 1 3.55 1h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 8.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
              </svg>
              95982*67
            </span>
            <span>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                <polyline points="22,6 12,13 2,6"/>
              </svg>
              info@zynthera.com
            </span>
          </div>

        </div>
      </div>
    </div>
  );
}