'use client';

import { useState, useEffect } from 'react';
import { formatDateBR, formatTimeBR, formatCurrencyBR } from '@/lib/utils';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardContent } from '@/components/ui/Card';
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
  observacoes: string;
}

interface Convite {
  id: string;
  evento_id: string;
  status: 'pendente' | 'confirmado' | 'recusado';
  evento: Evento;
}

interface Perfil {
  nome: string;
  email: string;
  telefone: string;
  pix_chave: string;
  especialidades: string[];
  avaliacao: number;
  total_eventos: number;
}

const mockConvites: Convite[] = [
  {
    id: '1',
    evento_id: 'evt-1',
    status: 'pendente',
    evento: {
      id: 'evt-1',
      titulo: 'Festa Infantil - João 5 anos',
      cliente: 'Família Silva',
      data_evento: '2026-12-15',
      hora_inicio: '14:00',
      hora_fim: '18:00',
      localizacao: 'Salão de Festas Primavera - Rua das Flores, 123',
      valor_cache: 180,
      perfil_exigido: 'Pintura Facial',
      observacoes: 'Tema: Super-heróis. Levar material para 30 crianças.',
    }
  },
  {
    id: '2',
    evento_id: 'evt-2',
    status: 'confirmado',
    evento: {
      id: 'evt-2',
      titulo: 'Evento Corporativo - Fim de Ano',
      cliente: 'TechCorp LTDA',
      data_evento: '2026-12-20',
      hora_inicio: '19:00',
      hora_fim: '23:00',
      localizacao: 'Espaço Vista Alegre - Av. Paulista, 1000',
      valor_cache: 250,
      perfil_exigido: 'Recreação Geral',
      observacoes: 'Evento para 200 funcionários. Dinâmicas de integração.',
    }
  },
  {
    id: '3',
    evento_id: 'evt-3',
    status: 'pendente',
    evento: {
      id: 'evt-3',
      titulo: 'Casamento - Área Kids',
      cliente: 'Maria & Pedro',
      data_evento: '2026-12-22',
      hora_inicio: '16:00',
      hora_fim: '22:00',
      localizacao: 'Chácara Vale Verde - Estrada Velha, Km 15',
      valor_cache: 200,
      perfil_exigido: 'Escultura em Balões',
      observacoes: 'Cerimônia às 17h. Crianças de 3 a 10 anos.',
    }
  },
];

const mockPerfil: Perfil = {
  nome: 'Lucas Silva',
  email: 'lucas@margenta.app',
  telefone: '(11) 98888-1111',
  pix_chave: 'lucas@pix',
  especialidades: ['Pintura Facial', 'Escultura em Balões'],
  avaliacao: 4.9,
  total_eventos: 47,
};

interface TabButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  badge?: number | null;
}

interface MenuItemProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  badge?: number;
  onClick: () => void;
}

interface BottomNavItemProps {
  active: boolean;
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  badge?: number;
}

interface ConvitesTabProps {
  convitesPendentes: Convite[];
  convitesConfirmados: Convite[];
  convitesRecusados: Convite[];
  onResponder: (id: string, status: 'confirmado' | 'recusado') => void;
  loading: boolean;
  pendingAction: string | null;
}

interface ConviteCardProps {
  convite: Convite;
  onResponder: (id: string, status: 'confirmado' | 'recusado') => void;
  loading: boolean;
}

interface ConviteCardConfirmadoProps {
  convite: Convite;
}

interface ConviteCardRecusadoProps {
  convite: Convite;
}

interface AgendaTabProps {
  convitesConfirmados: Convite[];
}

interface AgendaCardProps {
  convite: Convite;
  index: number;
}

interface PerfilTabProps {
  perfil: Perfil;
  ganhosConfirmados: number;
}

interface StatCardMiniProps {
  title: string;
  value: number | string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
}

interface InfoRowProps {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
}

export default function RecreadorPage() {
  const [activeTab, setActiveTab] = useState<'convites' | 'agenda' | 'perfil'>('convites');
  const [convites, setConvites] = useState<Convite[]>(mockConvites);
  const [loading, setLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const handleResponder = (conviteId: string, status: 'confirmado' | 'recusado') => {
    setPendingAction(conviteId);
    setLoading(true);
    setTimeout(() => {
      setConvites(convites.map(c =>
        c.id === conviteId ? { ...c, status } : c
      ));
      setLoading(false);
      setPendingAction(null);
    }, 800);
  };

  const convitesPendentes = convites.filter(c => c.status === 'pendente');
  const convitesConfirmados = convites.filter(c => c.status === 'confirmado');
  const convitesRecusados = convites.filter(c => c.status === 'recusado');

  const ganhosConfirmados = convitesConfirmados.reduce((acc, c) => acc + c.evento.valor_cache, 0);

  return (
    <div className="min-h-screen bg-gray-50 relative">
      {/* Top Bar / Header */}
      <header className="bg-indigo-600 text-white sticky top-0 z-40">
        <div className="px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button onClick={() => setMenuOpen(!menuOpen)} className="p-2 rounded-lg hover:bg-white/10">
                <Menu className="w-6 h-6" />
              </button>
              <div>
                <h1 className="font-bold text-lg">Margenta Recreação</h1>
                <p className="text-xs text-indigo-100">App do Recreador</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="bg-green-500/20 text-green-200 px-2 py-0.5 rounded-full text-xs font-medium flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-green-400 animate-pulse" />
                Online
              </span>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-t border-indigo-500/30 px-2">
          <TabButton
            active={activeTab === 'convites'}
            onClick={() => setActiveTab('convites')}
            icon={Bell}
            label="Convites"
            badge={convitesPendentes.length > 0 ? convitesPendentes.length : null}
          />
          <TabButton
            active={activeTab === 'agenda'}
            onClick={() => setActiveTab('agenda')}
            icon={Calendar}
            label="Minha Agenda"
            badge={convitesConfirmados.length > 0 ? convitesConfirmados.length : null}
          />
          <TabButton
            active={activeTab === 'perfil'}
            onClick={() => setActiveTab('perfil')}
            icon={User}
            label="Perfil"
          />
        </div>
      </header>

      {/* Side Menu */}
      {menuOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 lg:hidden" onClick={() => setMenuOpen(false)}>
          <div className="absolute top-0 right-0 bottom-0 w-72 bg-white shadow-xl" onClick={e => e.stopPropagation()}>
            <div className="p-4 border-b border-gray-100 flex items-center justify-between">
              <h2 className="font-bold text-gray-900">Menu</h2>
              <button onClick={() => setMenuOpen(false)} className="p-1 rounded hover:bg-gray-100">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-4 space-y-2">
              <MenuItem icon={Bell} label="Convites Pendentes" badge={convitesPendentes.length} onClick={() => { setActiveTab('convites'); setMenuOpen(false); }} />
              <MenuItem icon={Calendar} label="Minha Agenda" badge={convitesConfirmados.length} onClick={() => { setActiveTab('agenda'); setMenuOpen(false); }} />
              <MenuItem icon={User} label="Meu Perfil" onClick={() => { setActiveTab('perfil'); setMenuOpen(false); }} />
              <MenuItem icon={Heart} label="Favoritos" onClick={() => setMenuOpen(false)} />
              <MenuItem icon={Shield} label="Termos de Uso" onClick={() => setMenuOpen(false)} />
              <MenuItem icon={Shield} label="Política de Privacidade" onClick={() => setMenuOpen(false)} />
              <div className="pt-4 border-t border-gray-100">
                <p className="text-xs text-gray-500 text-center">Margenta Recreação v1.0.0</p>
                <p className="text-xs text-gray-400 text-center mt-1">100% Gratuito • Open Source</p>
              </div>
            </nav>
          </div>
        </div>
      )}

      {/* Content */}
      <main className="pb-24 lg:pb-8 px-4 py-4">
        {activeTab === 'convites' && (
          <ConvitesTab
            convitesPendentes={convitesPendentes}
            convitesConfirmados={convitesConfirmados}
            convitesRecusados={convitesRecusados}
            onResponder={handleResponder}
            loading={loading}
            pendingAction={pendingAction}
          />
        )}

        {activeTab === 'agenda' && (
          <AgendaTab convitesConfirmados={convitesConfirmados} />
        )}

        {activeTab === 'perfil' && (
          <PerfilTab perfil={mockPerfil} ganhosConfirmados={ganhosConfirmados} />
        )}
      </main>

      {/* Bottom Navigation - Mobile */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-gray-200 lg:hidden z-40">
        <div className="grid grid-cols-3">
          <BottomNavItem active={activeTab === 'convites'} onClick={() => setActiveTab('convites')} icon={Bell} label="Convites" badge={convitesPendentes.length} />
          <BottomNavItem active={activeTab === 'agenda'} onClick={() => setActiveTab('agenda')} icon={Calendar} label="Agenda" badge={convitesConfirmados.length} />
          <BottomNavItem active={activeTab === 'perfil'} onClick={() => setActiveTab('perfil')} icon={User} label="Perfil" />
        </div>
      </nav>
    </div>
  );
}

function TabButton({ active, onClick, icon: Icon, label, badge }: TabButtonProps) {
  return (
    <button
      onClick={onClick}
      className={`flex-1 py-2.5 flex flex-col items-center gap-1 transition-colors relative ${
        active
          ? 'text-white font-bold'
          : 'text-indigo-200 hover:text-white'
      }`}
    >
      <div className="relative">
        <Icon className="w-5 h-5" />
        {badge && badge > 0 && (
          <span className="absolute -top-1.5 -right-2 bg-red-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
      </div>
      <span className="text-xs">{label}</span>
      {active && (
        <div className="absolute bottom-0 left-1/2 -translate-x-1/2 w-8 h-1 bg-white rounded-full" />
      )}
    </button>
  );
}

function MenuItem({ icon: Icon, label, badge, onClick }: MenuItemProps) {
  return (
    <button onClick={onClick} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-gray-100 text-left transition-colors">
      <Icon className="w-5 h-5 text-gray-500" />
      <span className="font-medium text-gray-700">{label}</span>
      {badge && badge > 0 && (
        <span className="ml-auto bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full text-xs font-medium">
          {badge}
        </span>
      )}
    </button>
  );
}

function BottomNavItem({ active, onClick, icon: Icon, label, badge }: BottomNavItemProps) {
  return (
    <button onClick={onClick} className={`flex flex-col items-center justify-center py-2.5 gap-1 transition-colors ${active ? 'text-indigo-600' : 'text-gray-400'}`}>
      <div className="relative">
        <Icon className="w-6 h-6" />
        {badge && badge > 0 && (
          <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
      </div>
      <span className="text-xs font-medium">{label}</span>
    </button>
  );
}

function ConvitesTab({ convitesPendentes, convitesConfirmados, convitesRecusados, onResponder, loading, pendingAction }: ConvitesTabProps) {
  return (
    <div className="space-y-6 max-w-md mx-auto">
      {/* Convites Pendentes - Prioridade Alta */}
      {convitesPendentes.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-yellow-500" />
            Novos Convites ({convitesPendentes.length})
          </h2>
          <div className="space-y-3">
            {convitesPendentes.map((convite: Convite) => (
              <ConviteCard
                key={convite.id}
                convite={convite}
                onResponder={onResponder}
                loading={loading && pendingAction === convite.id}
              />
            ))}
          </div>
        </section>
      )}

      {/* Convites Confirmados - Próximos */}
      {convitesConfirmados.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-green-500" />
            Confirmados ({convitesConfirmados.length})
          </h2>
          <div className="space-y-3">
            {convitesConfirmados.map((convite: Convite) => (
              <ConviteCardConfirmado key={convite.id} convite={convite} />
            ))}
          </div>
        </section>
      )}

      {/* Histórico Recusados */}
      {convitesRecusados.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wider mb-3 flex items-center gap-2">
            <XCircle className="w-4 h-4 text-gray-400" />
            Recusados ({convitesRecusados.length})
          </h2>
          <div className="space-y-2">
            {convitesRecusados.map((convite: Convite) => (
              <ConviteCardRecusado key={convite.id} convite={convite} />
            ))}
          </div>
        </section>
      )}

      {convitesPendentes.length === 0 && convitesConfirmados.length === 0 && convitesRecusados.length === 0 && (
        <div className="text-center py-12">
          <Bell className="w-16 h-16 text-gray-300 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-gray-900 mb-2">Nenhum convite ainda</h3>
          <p className="text-gray-500">Quando um proprietário criar um evento compatível com seu perfil, você receberá uma notificação aqui.</p>
        </div>
      )}
    </div>
  );
}

function ConviteCard({ convite, onResponder, loading }: ConviteCardProps) {
  const { evento } = convite;

  return (
    <Card className="border-yellow-200 shadow-md">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-gray-900 mb-1">{evento.titulo}</h3>
            <p className="text-sm text-gray-600">{evento.cliente}</p>
          </div>
          <span className="bg-yellow-100 text-yellow-800 px-2 py-1 rounded-full text-xs font-medium flex items-center gap-1">
            <AlertCircle className="w-3 h-3" />
            Pendente
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 mb-4 p-3 bg-gray-50 rounded-lg">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-600" />
              <div>
                <p className="text-xs text-gray-500">Data</p>
                <p className="font-medium text-gray-900">{formatDateBR(evento.data_evento)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600" />
              <div>
                <p className="text-xs text-gray-500">Horário</p>
                <p className="font-medium text-gray-900">{formatTimeBR(evento.hora_inicio)} - {formatTimeBR(evento.hora_fim)}</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-gray-500">Local</p>
              <p className="font-medium text-gray-900 truncate">{evento.localizacao}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-indigo-600 shrink-0" />
            <div>
              <p className="text-xs text-gray-500">Cachê</p>
              <p className="font-bold text-green-600 text-lg">{formatCurrencyBR(evento.valor_cache)}</p>
            </div>
          </div>
        </div>

        {evento.observacoes && (
          <p className="text-sm text-gray-600 mb-4 p-2 bg-blue-50 rounded-lg border border-blue-100">
            <strong className="text-blue-800">Obs:</strong> {evento.observacoes}
          </p>
        )}

        <div className="flex items-center justify-between pt-3 border-t border-gray-100">
          <span className="text-sm text-gray-500">Perfil: {evento.perfil_exigido}</span>
          <div className="flex gap-2">
            <Button
              variant="danger"
              size="sm"
              className="flex-1"
              onClick={() => onResponder(convite.id, 'recusado')}
              disabled={loading}
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <XIcon className="w-4 h-4" />}
              <span>Recusar</span>
            </Button>
            <Button
              variant="success"
              size="sm"
              className="flex-1"
              onClick={() => onResponder(convite.id, 'confirmado')}
              disabled={loading}
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              <span>Aceitar</span>
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function ConviteCardConfirmado({ convite }: ConviteCardConfirmadoProps) {
  const { evento } = convite;

  return (
    <Card className="border-green-200">
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-gray-900 mb-1">{evento.titulo}</h3>
            <p className="text-sm text-gray-600">{evento.cliente}</p>
          </div>
          <span className="bg-green-100 text-green-800 px-2 py-1 rounded-full text-xs font-medium flex items-center gap-1">
            <CheckCircle className="w-3 h-3" />
            Confirmado
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 mb-3 p-3 bg-gray-50 rounded-lg">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-600" />
              <div>
                <p className="text-xs text-gray-500">Data</p>
                <p className="font-medium text-gray-900">{formatDateBR(evento.data_evento)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-600" />
              <div>
                <p className="text-xs text-gray-500">Horário</p>
                <p className="font-medium text-gray-900">{formatTimeBR(evento.hora_inicio)} - {formatTimeBR(evento.hora_fim)}</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-gray-500">Local</p>
              <p className="font-medium text-gray-900 truncate">{evento.localizacao}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <DollarSign className="w-4 h-4 text-indigo-600 shrink-0" />
            <div>
              <p className="text-xs text-gray-500">Cachê</p>
              <p className="font-bold text-green-600">{formatCurrencyBR(evento.valor_cache)}</p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" className="flex-1">
            <Navigation className="w-4 h-4 mr-1" />
            Navegar
          </Button>
          <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50">
            Cancelar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function ConviteCardRecusado({ convite }: ConviteCardRecusadoProps) {
  const { evento } = convite;

  return (
    <Card className="border-gray-200 bg-gray-50/50">
      <CardContent className="p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-2 h-2 rounded-full bg-gray-400" />
            <div>
              <p className="font-medium text-gray-700">{evento.titulo}</p>
              <p className="text-sm text-gray-500">{formatDateBR(evento.data_evento)} • {formatTimeBR(evento.hora_inicio)} - {formatTimeBR(evento.hora_fim)}</p>
            </div>
          </div>
          <span className="text-xs text-gray-400 flex items-center gap-1">
            <XCircle className="w-3 h-3" />
            Recusado
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

function AgendaTab({ convitesConfirmados }: AgendaTabProps) {
  if (convitesConfirmados.length === 0) {
    return (
      <div className="text-center py-12 max-w-md mx-auto">
        <Calendar className="w-16 h-16 text-gray-300 mx-auto mb-4" />
        <h3 className="text-lg font-medium text-gray-900 mb-2">Agenda vazia</h3>
        <p className="text-gray-500 mb-6">Seus eventos confirmados aparecerão aqui. Aceite convites na aba "Convites" para preencher sua agenda.</p>
        <p className="text-sm text-gray-400">Ganhos confirmados: R$ 0,00</p>
      </div>
    );
  }

  const sorted = [...convitesConfirmados].sort((a, b) =>
    new Date(a.evento.data_evento).getTime() - new Date(b.evento.data_evento).getTime()
  );

  return (
    <div className="space-y-4 max-w-md mx-auto">
      <div className="bg-indigo-600 text-white rounded-xl p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-indigo-100 text-sm">Ganhos Confirmados</p>
            <p className="text-2xl font-bold">{formatCurrencyBR(sorted.reduce((acc, c) => acc + c.evento.valor_cache, 0))}</p>
          </div>
          <DollarSign className="w-10 h-10 text-indigo-200" />
        </div>
      </div>

      <div className="space-y-3">
        {sorted.map((convite: Convite, index: number) => (
          <AgendaCard key={convite.id} convite={convite} index={index} />
        ))}
      </div>
    </div>
  );
}

function AgendaCard({ convite, index }: AgendaCardProps) {
  const { evento } = convite;
  const isToday = new Date(evento.data_evento).toDateString() === new Date().toDateString();

  return (
    <Card className={`relative overflow-hidden ${isToday ? 'ring-2 ring-indigo-500' : ''}`}>
      {isToday && (
        <div className="absolute top-0 left-0 right-0 h-1 bg-indigo-500" />
      )}
      <CardContent className="p-4">
        <div className="flex items-start gap-3">
          <div className={`flex-shrink-0 w-12 h-12 rounded-xl flex items-center justify-center ${
            isToday ? 'bg-indigo-100 text-indigo-600' : 'bg-gray-100 text-gray-500'
          }`}>
            <span className="font-bold text-lg">{index + 1}</span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <h3 className="font-semibold text-gray-900">{evento.titulo}</h3>
              {isToday && (
                <span className="bg-indigo-100 text-indigo-700 px-2 py-0.5 rounded-full text-xs font-medium">
                  Hoje
                </span>
              )}
            </div>
            <p className="text-sm text-gray-600 mb-2">{evento.cliente}</p>
            <div className="flex flex-wrap gap-3 text-sm text-gray-600">
              <span className="flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> {formatDateBR(evento.data_evento)}
              </span>
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {formatTimeBR(evento.hora_inicio)} - {formatTimeBR(evento.hora_fim)}
              </span>
            </div>
            <p className="mt-2 text-xs text-gray-500 truncate flex items-center gap-1">
              <MapPin className="w-3 h-3" /> {evento.localizacao}
            </p>
          </div>
          <div className="text-right">
            <p className="font-bold text-green-600">{formatCurrencyBR(evento.valor_cache)}</p>
            <p className="text-xs text-gray-500">Cachê</p>
          </div>
        </div>

        <div className="mt-3 flex gap-2">
          <Button variant="outline" size="sm" className="flex-1">
            <Navigation className="w-4 h-4 mr-1" />
            Navegar
          </Button>
          <Button variant="ghost" size="sm" className="text-red-600 hover:bg-red-50 flex-1">
            Cancelar
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PerfilTab({ perfil, ganhosConfirmados }: PerfilTabProps) {
  return (
    <div className="max-w-md mx-auto space-y-6">
      {/* Profile Header */}
      <Card className="p-6 text-center">
        <div className="w-24 h-24 rounded-2xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center mx-auto mb-4 text-3xl font-bold text-white">
          {perfil.nome.split(' ').map((n: string) => n[0]).join('')}
        </div>
        <h2 className="text-2xl font-bold text-gray-900">{perfil.nome}</h2>
        <p className="text-gray-500 mb-2">{perfil.email}</p>
        <p className="text-gray-500 text-sm">{perfil.telefone}</p>

        <div className="flex flex-wrap items-center justify-center gap-2 mt-4">
          {perfil.especialidades.map((esp: string, i: number) => (
            <span key={i} className="px-3 py-1 bg-indigo-100 text-indigo-700 rounded-full text-sm font-medium">
              {esp}
            </span>
          ))}
        </div>

        <div className="mt-4 flex items-center justify-center gap-1">
          <Star className="w-5 h-5 fill-yellow-400 text-yellow-400" />
          <span className="font-bold text-lg text-gray-900">{perfil.avaliacao}</span>
          <span className="text-gray-500">({perfil.total_eventos} eventos)</span>
        </div>
      </Card>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-3">
        <StatCardMini title="Eventos" value={perfil.total_eventos} icon={Calendar} color="bg-blue-500" />
        <StatCardMini title="Ganhos" value={formatCurrencyBR(ganhosConfirmados)} icon={DollarSign} color="bg-green-500" />
        <StatCardMini title="Avaliação" value={perfil.avaliacao} icon={Star} color="bg-yellow-500" />
      </div>

      {/* Info Sections */}
      <Card>
        <CardHeader>
          <h3 className="font-semibold text-gray-900 flex items-center gap-2">
            <User className="w-5 h-5 text-indigo-600" />
            Informações Pessoais
          </h3>
        </CardHeader>
        <CardContent className="space-y-3">
          <InfoRow label="E-mail" value={perfil.email} icon={User} />
          <InfoRow label="Telefone" value={perfil.telefone} icon={User} />
          <InfoRow label="Chave PIX" value={perfil.pix_chave} icon={DollarSign} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="font-semibold text-gray-900 flex items-center gap-2">
            <Shield className="w-5 h-5 text-indigo-600" />
            Sobre a Margenta
          </h3>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-gray-600">
          <p>Sistema de escalação de recreadores 100% gratuito.</p>
          <p>Sem taxas, sem comissão, sem mensalidade.</p>
          <p className="text-indigo-600 font-medium">Open Source • MIT License</p>
        </CardContent>
      </Card>

      <Card className="bg-red-50 border-red-200">
        <CardContent className="pt-6">
          <Button variant="danger" className="w-full" size="lg">
            Sair da Conta
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCardMini({ title, value, icon: Icon, color }: StatCardMiniProps) {
  return (
    <Card className="p-4 text-center">
      <div className={`p-2 rounded-xl ${color} text-white mx-auto mb-2 w-10 h-10 flex items-center justify-center`}>
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-sm text-gray-500">{title}</p>
      <p className="font-bold text-gray-900">{value}</p>
    </Card>
  );
}

function InfoRow({ label, value, icon: Icon }: InfoRowProps) {
  return (
    <div className="flex items-center gap-3 p-2 bg-gray-50 rounded-lg">
      <Icon className="w-5 h-5 text-gray-400" />
      <div>
        <p className="text-xs text-gray-500">{label}</p>
        <p className="font-medium text-gray-900">{value}</p>
      </div>
    </div>
  );
}