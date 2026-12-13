import { Capacitor } from '@capacitor/core';
import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/auth/AuthProvider';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';

export function Login() {
  const { session, loading } = useAuth();
  const reset = new URLSearchParams(window.location.search).has('redefinir');
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (loading) return null;
  const changing = reset && !!session;
  const title = changing
    ? 'Salvar nova senha'
    : mode === 'forgot'
      ? 'Enviar link'
      : mode === 'signin'
        ? 'Entrar'
        : 'Criar conta';
  if (session && !changing) return <Navigate to="/" replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    if (changing) {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) setError(translate(error.message));
      else window.location.replace('/');
    } else if (mode === 'forgot') {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: Capacitor.isNativePlatform() ? undefined : window.location.origin + '/login?redefinir=1',
      });
      if (error) setError(translate(error.message));
      else setInfo('Se houver uma conta com esse e-mail, você receberá o link de recuperação.');
    } else if (mode === 'signin') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(translate(error.message));
    } else {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) setError(translate(error.message));
      else if (!data.session) setInfo('Conta criada! Confira seu e-mail para confirmar o cadastro.');
    }
    setBusy(false);
  }

  function toggleMode() {
    setMode(mode === 'signin' ? 'signup' : 'signin');
    setError(null);
    setInfo(null);
  }

  return (
    <div className="flex min-h-svh flex-col items-center justify-center gap-6 p-4">
      <Logo />
      <Card className="w-full max-w-sm p-6">
        <div className="mb-6 space-y-1">
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="text-muted-foreground text-sm">
            {changing
              ? 'Escolha sua nova senha.'
              : mode === 'forgot'
                ? 'Digite o e-mail da conta.'
                : reset
                  ? 'Link inválido ou expirado. Solicite outro link.'
                  : mode === 'signin'
                    ? 'Bem-vindo de volta.'
                    : 'Comece a organizar seu dinheiro.'}
          </p>
        </div>
        <form onSubmit={onSubmit} className="space-y-4">
          {!changing && (
            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          )}
          {mode !== 'forgot' && (
            <div className="space-y-2">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                autoComplete={!changing && mode === 'signin' ? 'current-password' : 'new-password'}
                minLength={6}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          {error && <p className="text-destructive text-sm">{error}</p>}
          {info && <p className="text-success text-sm">{info}</p>}
          <Button type="submit" className="w-full" disabled={busy}>
            {busy ? 'Aguarde…' : title}
          </Button>
        </form>
        {!changing && mode === 'signin' && (
          <button
            type="button"
            className="text-primary min-h-11 w-full text-sm"
            onClick={() => {
              setMode('forgot');
              setError(null);
              setInfo(null);
              setPassword('');
            }}
          >
            Esqueci minha senha
          </button>
        )}
        {!changing && (
          <p className="text-muted-foreground mt-4 text-center text-sm">
            {mode === 'signin' ? 'Ainda não tem conta? ' : 'Já tem conta? '}
            <button
              type="button"
              className="text-foreground font-medium underline-offset-4 hover:underline"
              onClick={toggleMode}
            >
              {mode === 'signin' ? 'Criar conta' : 'Entrar'}
            </button>
          </p>
        )}
      </Card>
      <ThemeToggle />
    </div>
  );
}

function translate(msg: string) {
  if (msg.includes('Invalid login credentials')) return 'E-mail ou senha inválidos.';
  if (msg.includes('Email not confirmed')) return 'Confirme seu e-mail antes de entrar.';
  if (msg.includes('User already registered')) return 'Este e-mail já está cadastrado.';
  return msg;
}
