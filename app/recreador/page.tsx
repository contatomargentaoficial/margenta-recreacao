'use client';

import { useState, useEffect } from 'react';
import { formatDateBR, formatTimeBR, formatCurrencyBR } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { supabase } from '@/lib/supabase';
import { AuthGuard, useSessao } from '@/components/auth/AuthGuard';
import { sair } from '@/lib/auth';
import { TalentoPicker } from '@/components/TalentoPicker';
import {
  Calendar, Clock, MapPin, DollarSign, CheckCircle, XCircle,
  AlertCircle, User, Star, Navigation, Bell, Menu, X,
  Check, X as XIcon, Loader2, Heart, Shield
} from 'lucide-react';

interface Evento {
  id: string;
  titulo: string;
  cliente: string;
  data_evento: string;
  hora_inicio: string;
  hora_fim: string;
  localizacao: string;
  valor_cache: number;
  perfil_exigido: string;
  talentos_exigidos?: string[];
  observacoes: string;
}

interface Convite {
  id: string;
  evento_id: string;
  status: 'pendente' | 'confirmado' | 'recusado';
  evento: Evento;
}

export default function RecreadorPage() {
  return (
    <AuthGuard tipo="recreador">
      <AppRecreador />
    </AuthGuard>
  );
}

function AppRecreador() {
  const { user, perfil } = useSessao();
  const [activeTab, setActiveTab] = useState<'convites' | 'agenda' | 'perfil'>('convites');
  const [convites, setConvites] = useState<Convite[]>([]);
  const [loading, setLoading] = useState(true);
  const [meusTalentos, setMeusTalentos] = useState<string[]>([]);
  const [salvandoTalentos, setSalvandoTalentos] = useState(false);
  const [msgPerfil, setMsgPerfil] = useState('');

  useEffect(() => {
    async function carregarDados() {
      setLoading(true);
      try {
        const { data: prof } = await supabase
          .from('profissionais')
          .select('id, especialidades')
          .eq('user_id', user.id)
          .maybeSingle();
        if (!prof) {
          setConvites([]);
          return;
        }
        setMeusTalentos(prof.especialidades ?? []);
        const { data, error } = await supabase
          .from('convites_escala')
          .select('*, evento:eventos(*)')
          .eq('profissional_id', prof.id);
        if (error) throw error;
        setConvites((data as any) || []);
      } catch (err) {
        console.error('Erro:', err);
      } finally {
        setLoading(false);
      }
    }
    carregarDados();
  }, [user.id]);

  const handleResponder = async (conviteId: string, status: 'confirmado' | 'recusado') => {
    try {
      await supabase
        .from('convites_escala')
        .update({ status, respondido_em: new Date().toISOString() })
        .eq('id', conviteId);

      setConvites(convites.map(c => c.id === conviteId ? { ...c, status } : c));
    } catch (err) {
      console.error(err);
    }
  };

  const salvarTalentos = async () => {
    setMsgPerfil('');
    if (meusTalentos.length === 0) {
      setMsgPerfil('Escolha pelo menos um talento.');
      return;
    }
    setSalvandoTalentos(true);
    const { error } = await supabase.from('profissionais').update({ especialidades: meusTalentos }).eq('user_id', user.id);
    setSalvandoTalentos(false);
    setMsgPerfil(error ? 'Não foi possível salvar. Tente de novo.' : 'Talentos salvos! Você vai receber convites de eventos que pedem qualquer um deles.');
  };

  const convitesPendentes = convites.filter(c => c.status === 'pendente');
  const convitesConfirmados = convites.filter(c => c.status === 'confirmado');
  const convitesRecusados = convites.filter(c => c.status === 'recusado');

  return (
    <div className="min-h-screen bg-gray-50 pb-20">
      <header className="bg-indigo-600 text-white sticky top-0 z-40 p-4">
        <h1 className="font-bold text-lg">Margenta Recreação</h1>
        <p className="text-xs text-indigo-100">Olá, {perfil.nome.split(' ')[0]}!</p>

        <div className="flex mt-4 border-t border-indigo-500/30 pt-2">
            <button onClick={() => setActiveTab('convites')} className={`flex-1 py-2 text-xs font-medium ${activeTab === 'convites' ? 'text-white' : 'text-indigo-200'}`}>Convites ({convitesPendentes.length})</button>
            <button onClick={() => setActiveTab('agenda')} className={`flex-1 py-2 text-xs font-medium ${activeTab === 'agenda' ? 'text-white' : 'text-indigo-200'}`}>Agenda</button>
            <button onClick={() => setActiveTab('perfil')} className={`flex-1 py-2 text-xs font-medium ${activeTab === 'perfil' ? 'text-white' : 'text-indigo-200'}`}>Perfil</button>
        </div>
      </header>

      <main className="p-4">
        {loading ? <div className="text-center py-10"><Loader2 className="w-8 h-8 animate-spin mx-auto"/></div> :
         activeTab === 'convites' && (
          <div className="space-y-4">
             {convitesPendentes.map(c => (
               <Card key={c.id} className="p-4 border-yellow-200">
                  <h3 className="font-bold">{c.evento.titulo}</h3>
                  <p className="text-sm text-gray-500">{formatDateBR(c.evento.data_evento)} · {formatTimeBR(c.evento.hora_inicio)} às {formatTimeBR(c.evento.hora_fim)}</p>
                  <p className="text-sm text-gray-500">{c.evento.localizacao} · <strong className="text-gray-900">{formatCurrencyBR(c.evento.valor_cache)}</strong></p>
                  <div className="flex flex-wrap gap-1.5 my-2">
                    {(c.evento.talentos_exigidos?.length ? c.evento.talentos_exigidos : [c.evento.perfil_exigido]).map(t => (
                      <span key={t} className={`px-2 py-0.5 rounded-full text-xs font-semibold ${meusTalentos.includes(t) ? 'bg-indigo-600 text-white' : 'bg-gray-100 text-gray-600'}`}>{t}</span>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Button variant="danger" size="sm" onClick={() => handleResponder(c.id, 'recusado')}>Recusar</Button>
                    <Button variant="success" size="sm" onClick={() => handleResponder(c.id, 'confirmado')}>Aceitar</Button>
                  </div>
               </Card>
             ))}
             {convitesPendentes.length === 0 && <p className="text-center text-sm text-gray-500 py-10">Nenhum convite pendente.</p>}
          </div>
        )}
        {!loading && activeTab === 'agenda' && (
          <div className="space-y-3">
            {convitesConfirmados.map(c => (
              <Card key={c.id} className="p-4">
                <h3 className="font-bold">{c.evento.titulo}</h3>
                <p className="text-sm text-gray-500">{formatDateBR(c.evento.data_evento)} · {formatTimeBR(c.evento.hora_inicio)} às {formatTimeBR(c.evento.hora_fim)}</p>
                <p className="text-sm text-gray-500">{c.evento.localizacao}</p>
              </Card>
            ))}
            {convitesConfirmados.length === 0 && <p className="text-center text-sm text-gray-500 py-10">Nenhum evento confirmado ainda.</p>}
          </div>
        )}
        {!loading && activeTab === 'perfil' && (
          <Card className="p-5 space-y-4">
            <div>
              <p className="font-bold text-gray-900">{perfil.nome}</p>
              <p className="text-sm text-gray-500">{user.email}</p>
            </div>
            <TalentoPicker label="Meus talentos" ajuda="Toque para marcar ou desmarcar." value={meusTalentos} onChange={setMeusTalentos} />
            {msgPerfil && <p className="text-sm text-indigo-700" role="status">{msgPerfil}</p>}
            <Button className="w-full" onClick={salvarTalentos} isLoading={salvandoTalentos}>Salvar talentos</Button>
            <Button variant="secondary" className="w-full" onClick={sair}>Sair da conta</Button>
          </Card>
        )}
      </main>
    </div>
  );
}
