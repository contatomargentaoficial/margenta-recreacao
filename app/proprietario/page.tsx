'use client';

import { useState, useEffect } from 'react';
import { formatDateBR, formatTimeBR, formatCurrencyBR } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { supabase } from '@/lib/supabase';
import { AuthGuard, useSessao } from '@/components/auth/AuthGuard';
import { sair } from '@/lib/auth';
import { dispararConvitesParaEvento } from '@/lib/api';
import { TalentoPicker } from '@/components/TalentoPicker';
import { PlanoBanner, ModalPagamentoPix, useAssinatura, podeCriarEvento, mensagemLimitePlano } from '@/components/PlanoBanner';
import {
  Plus, Calendar, Clock, MapPin, DollarSign, UserPlus,
  CheckCircle, XCircle, AlertCircle, Trash2, Edit,
  Filter, Download, RefreshCw, Loader2, X, LogOut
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
  vagas_totais: number;
  vagas_confirmadas: number;
  status: string;
  observacoes?: string;
}

interface FormData {
  titulo: string;
  cliente: string;
  data_evento: string;
  hora_inicio: string;
  hora_fim: string;
  localizacao: string;
  valor_cache: string;
  perfil_exigido: string;
  vagas_totais: string;
  observacoes: string;
}

export default function ProprietarioPage() {
  return (
    <AuthGuard tipo="proprietario">
      <PainelProprietario />
    </AuthGuard>
  );
}

function PainelProprietario() {
  const { user, perfil } = useSessao();
  const [eventos, setEventos] = useState<Evento[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingEvento, setEditingEvento] = useState<Evento | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [talentos, setTalentos] = useState<string[]>([]);
  const [erroForm, setErroForm] = useState('');
  const [aviso, setAviso] = useState('');
  const { assinatura, recarregar: recarregarAssinatura } = useAssinatura(user.id);
  const [showAssinatura, setShowAssinatura] = useState(false);
  const [formData, setFormData] = useState<FormData>({
    titulo: '',
    cliente: '',
    data_evento: '',
    hora_inicio: '',
    hora_fim: '',
    localizacao: '',
    valor_cache: '',
    perfil_exigido: '',
    vagas_totais: '1',
    observacoes: '',
  });

  const carregarEventos = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('eventos')
        .select('*')
        .eq('proprietario_id', user.id)
        .order('data_evento', { ascending: true });

      if (error || !data) {
        setEventos([]);
      } else {
        setEventos(data as Evento[]);
      }
    } catch (err) {
      console.error(err);
      setEventos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    carregarEventos();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroForm('');
    if (talentos.length === 0) {
      setErroForm('Escolha pelo menos um talento para o evento.');
      return;
    }
    setSubmitting(true);

    const payload = {
      titulo: formData.titulo,
      cliente: formData.cliente,
      data_evento: formData.data_evento,
      hora_inicio: formData.hora_inicio,
      hora_fim: formData.hora_fim,
      localizacao: formData.localizacao,
      valor_cache: Number(formData.valor_cache),
      perfil_exigido: talentos.join(', '),
      talentos_exigidos: talentos,
      vagas_totais: Number(formData.vagas_totais),
      observacoes: formData.observacoes,
    };

    try {
      let eventoId: string;
      if (editingEvento) {
        const { error } = await supabase.from('eventos').update(payload).eq('id', editingEvento.id).eq('proprietario_id', user.id);
        if (error) throw error;
        eventoId = editingEvento.id;
      } else {
        const { data, error } = await supabase
          .from('eventos')
          .insert([{ ...payload, vagas_confirmadas: 0, status: 'aberto', proprietario_id: user.id }])
          .select('id')
          .single();
        if (error) throw error;
        eventoId = data.id;
      }
      // Convida quem tem algum dos talentos (na edição, só quem ainda não foi convidado)
      const novos = await dispararConvitesParaEvento(eventoId, talentos);
      setAviso(
        novos > 0
          ? `${novos} recreador${novos > 1 ? 'es' : ''} convidado${novos > 1 ? 's' : ''} para "${payload.titulo}".`
          : editingEvento
            ? `Evento "${payload.titulo}" salvo. Nenhum recreador novo para convidar.`
            : `Evento "${payload.titulo}" criado, mas ainda não há recreadores com esses talentos na rede.`
      );
      carregarEventos();
      if (!editingEvento) recarregarAssinatura();
      setShowModal(false);
    } catch (err) {
      console.error(err);
      setErroForm(mensagemLimitePlano(err) ?? 'Não foi possível salvar o evento. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (evento: Evento) => {
    setEditingEvento(evento);
    setErroForm('');
    setTalentos(evento.talentos_exigidos?.length ? evento.talentos_exigidos : evento.perfil_exigido ? [evento.perfil_exigido] : []);
    setFormData({
      titulo: evento.titulo,
      cliente: evento.cliente,
      data_evento: evento.data_evento,
      hora_inicio: evento.hora_inicio,
      hora_fim: evento.hora_fim,
      localizacao: evento.localizacao,
      valor_cache: evento.valor_cache.toString(),
      perfil_exigido: evento.perfil_exigido,
      vagas_totais: evento.vagas_totais.toString(),
      observacoes: evento.observacoes || '',
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (confirm('Excluir evento?')) {
      await supabase.from('eventos').delete().eq('id', id).eq('proprietario_id', user.id);
      carregarEventos();
    }
  };

  const getStatusInfo = (evento: Evento) => {
    if (evento.vagas_confirmadas >= evento.vagas_totais) return { label: 'Preenchido', color: 'bg-emerald-100 text-emerald-800', icon: CheckCircle };
    if (evento.vagas_confirmadas > 0) return { label: `${evento.vagas_confirmadas}/${evento.vagas_totais}`, color: 'bg-amber-100 text-amber-800', icon: AlertCircle };
    return { label: 'Aberto', color: 'bg-rose-100 text-rose-800', icon: XCircle };
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-indigo-600 text-white py-4 sticky top-0 z-40 shadow-lg">
        <div className="container px-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center font-bold">M</div>
            <div>
              <h1 className="font-bold text-lg">Margenta Recreação</h1>
              <p className="text-xs text-indigo-100">{perfil.empresa_nome || perfil.nome}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={carregarEventos} className="text-white hover:bg-white/10"><RefreshCw className="w-4 h-4" /></Button>
            <Button variant="ghost" size="sm" onClick={sair} className="text-white hover:bg-white/10" aria-label="Sair" title="Sair"><LogOut className="w-4 h-4 sm:mr-1" /><span className="hidden sm:inline">Sair</span></Button>
            <Button size="sm" onClick={() => { if (!podeCriarEvento(assinatura)) { setShowAssinatura(true); return; } setEditingEvento(null); setFormData({titulo:'',cliente:'',data_evento:'',hora_inicio:'',hora_fim:'',localizacao:'',valor_cache:'',perfil_exigido:'',vagas_totais:'1',observacoes:''}); setTalentos([]); setErroForm(''); setShowModal(true); }} className="bg-white text-indigo-600 hover:bg-indigo-50"><Plus className="w-4 h-4 mr-1" /> Novo</Button>
          </div>
        </div>
      </header>

      <main className="container px-4 py-6">
        <PlanoBanner assinatura={assinatura} abrirPagamento={() => setShowAssinatura(true)} />
        {showAssinatura && (
          <ModalPagamentoPix empresaId={user.id} valor={assinatura?.valor ?? 150}
            onClose={() => setShowAssinatura(false)} onInformado={recarregarAssinatura} />
        )}
        {aviso && (
          <div className="mb-6 flex items-start justify-between gap-3 rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-800" role="status">
            <span className="flex items-center gap-2"><CheckCircle className="w-5 h-5 shrink-0" /> {aviso}</span>
            <button onClick={() => setAviso('')} aria-label="Fechar aviso"><X className="w-4 h-4" /></button>
          </div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <StatCard title="Abertos" value={eventos.filter(e => e.status === 'aberto').length} icon={Calendar} color="bg-rose-500" />
          <StatCard title="Escalados" value={eventos.filter(e => e.vagas_confirmadas >= e.vagas_totais).length} icon={CheckCircle} color="bg-emerald-500" />
          <StatCard title="Vagas" value={eventos.reduce((acc, e) => acc + e.vagas_totais, 0)} icon={UserPlus} color="bg-indigo-500" />
          <StatCard title="Previsto" value={formatCurrencyBR(eventos.reduce((acc, e) => acc + (e.valor_cache * e.vagas_totais), 0))} icon={DollarSign} color="bg-amber-500" />
        </div>

        <div className="space-y-4">
          {loading ? <div className="text-center py-20"><Loader2 className="w-8 h-8 animate-spin mx-auto text-indigo-600" /></div> :
            eventos.length === 0 ? <div className="text-center py-20 text-gray-500">Nenhum evento cadastrado.</div> :
            eventos.map(e => (
              <Card key={e.id} className="hover:shadow-md transition-shadow">
                <div className="p-5">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <h3 className="font-bold text-lg text-gray-900">{e.titulo}</h3>
                      <p className="text-sm text-gray-500">{e.cliente}</p>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold flex items-center gap-1 ${getStatusInfo(e).color}`}>
                      {e.status === 'aberto' ? <AlertCircle className="w-3 h-3" /> : <CheckCircle className="w-3 h-3" />}
                      {getStatusInfo(e).label}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3 text-sm text-gray-600 mb-4">
                    <div className="flex items-center gap-2"><Calendar className="w-4 h-4 text-indigo-500" /> {formatDateBR(e.data_evento)}</div>
                    <div className="flex items-center gap-2"><Clock className="w-4 h-4 text-indigo-500" /> {formatTimeBR(e.hora_inicio)} - {formatTimeBR(e.hora_fim)}</div>
                    <div className="flex items-center gap-2"><MapPin className="w-4 h-4 text-indigo-500" /> <span className="truncate">{e.localizacao}</span></div>
                    <div className="flex items-center gap-2"><DollarSign className="w-4 h-4 text-indigo-500" /> {formatCurrencyBR(e.valor_cache)}</div>
                  </div>
                  <div className="flex justify-between items-center pt-4 border-t border-gray-50">
                    <div className="flex flex-wrap gap-1.5">
                      {(e.talentos_exigidos?.length ? e.talentos_exigidos : [e.perfil_exigido]).map(t => (
                        <span key={t} className="px-2 py-0.5 rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">{t}</span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Button variant="ghost" size="sm" onClick={() => handleEdit(e)}><Edit className="w-4 h-4" /></Button>
                      <Button variant="ghost" size="sm" onClick={() => handleDelete(e.id)} className="text-rose-600"><Trash2 className="w-4 h-4" /></Button>
                    </div>
                  </div>
                </div>
              </Card>
            ))
          }
        </div>
      </main>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-gray-900/60 backdrop-blur-sm">
          <Card className="w-full max-w-lg shadow-2xl max-h-[90vh] overflow-y-auto">
            <CardHeader className="flex flex-row items-center justify-between">
              <h2 className="text-xl font-bold text-gray-900">{editingEvento ? 'Editar' : 'Novo'} Evento</h2>
              <button onClick={() => setShowModal(false)}><X className="w-6 h-6" /></button>
            </CardHeader>
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <Input label="Título" value={formData.titulo} onChange={e => setFormData({...formData, titulo: e.target.value})} required />
              <Input label="Cliente" value={formData.cliente} onChange={e => setFormData({...formData, cliente: e.target.value})} required />
              <div className="grid grid-cols-2 gap-4">
                <Input label="Data" type="date" value={formData.data_evento} onChange={e => setFormData({...formData, data_evento: e.target.value})} required />
                <Input label="Cachê (R$)" type="number" value={formData.valor_cache} onChange={e => setFormData({...formData, valor_cache: e.target.value})} required />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Input label="Início" type="time" value={formData.hora_inicio} onChange={e => setFormData({...formData, hora_inicio: e.target.value})} required />
                <Input label="Fim" type="time" value={formData.hora_fim} onChange={e => setFormData({...formData, hora_fim: e.target.value})} required />
              </div>
              <Input label="Local" value={formData.localizacao} onChange={e => setFormData({...formData, localizacao: e.target.value})} required />
              <div className="grid grid-cols-2 gap-4">
                <Input label="Vagas" type="number" value={formData.vagas_totais} onChange={e => setFormData({...formData, vagas_totais: e.target.value})} required />
                <div />
              </div>
              <TalentoPicker
                label="Talentos que o evento precisa"
                ajuda="Marque quantos quiser. Convidamos quem tem qualquer um deles. Não achou? Crie um novo."
                value={talentos}
                onChange={setTalentos}
                podeCriar
              />
              {erroForm && <p className="text-sm font-medium text-rose-600" role="alert">{erroForm}</p>}
              <Button type="submit" className="w-full py-4 mt-4" isLoading={submitting}>{editingEvento ? 'Salvar' : 'Criar e Disparar'}</Button>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}

function StatCard({ title, value, icon: Icon, color }: any) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <div className={`p-2 rounded-lg ${color} text-white`}><Icon className="w-5 h-5" /></div>
        <div>
          <p className="text-xs text-gray-500 font-medium uppercase tracking-wider">{title}</p>
          <p className="text-xl font-bold text-gray-900">{value}</p>
        </div>
      </div>
    </Card>
  );
}
