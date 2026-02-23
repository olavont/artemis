import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Car, Clock, AlertTriangle, CheckCircle2, TrendingUp, Gauge } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, ResponsiveContainer } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { format, subDays, startOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import { isKeycloakUser, proxyFetch } from "@/hooks/useProxyData";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Check, ChevronsUpDown } from "lucide-react";
import { cn } from "@/lib/utils";

import { useToast } from "@/hooks/use-toast";

export default function Dashboard() {
  const { toast } = useToast();
  const [stats, setStats] = useState({
    totalViaturas: 0,
    disponiveis: 0,
    empenhadas: 0,
    manutencao: 0,
  });

  const [protocolosPorDia, setProtocolosPorDia] = useState<{ data: string; quantidade: number }[]>([]);
  const [tempoMedioEmpenho, setTempoMedioEmpenho] = useState<string>("0h 0min");
  const [mediaKmPercorridos, setMediaKmPercorridos] = useState<string>("0.0");
  const [divergenciasCount, setDivergenciasCount] = useState<number>(0);
  const [divergenciasList, setDivergenciasList] = useState<any[]>([]);
  const [sinistrosCount, setSinistrosCount] = useState<number>(0);
  const [periodo, setPeriodo] = useState(7);
  const [equipes, setEquipes] = useState<any[]>([]);
  const [localidades, setLocalidades] = useState<any[]>([]);
  const [selectedEquipe, setSelectedEquipe] = useState<string>("all");
  const [selectedLocalidade, setSelectedLocalidade] = useState<string>("all");
  const [isGestor, setIsGestor] = useState<boolean>(false);
  const [openLocalidade, setOpenLocalidade] = useState(false);
  const [openEquipe, setOpenEquipe] = useState(false);

  useEffect(() => {
    fetchFilterContext();
  }, []);

  const fetchFilterContext = async () => {
    if (isKeycloakUser()) {
      const { data, error } = await proxyFetch<any>("get_dashboard_filters_context");
      if (!error && data) {
        setEquipes(data.equipes || []);
        setLocalidades(data.localidades || []);
        setIsGestor(data.isGestorOrAdmin);

        if (!data.isGestorOrAdmin) {
          if (data.userEquipeId) setSelectedEquipe(data.userEquipeId);
          if (data.userLocalidadeId) setSelectedLocalidade(data.userLocalidadeId);
        }
      }
    }
  };

  useEffect(() => {
    fetchStats();
    fetchProtocolosStats();
  }, [periodo, selectedEquipe, selectedLocalidade]);

  const fetchStats = async () => {
    if (isKeycloakUser()) {
      const payload: any = { periodo };
      if (selectedEquipe !== "all") payload.equipe_id = selectedEquipe;
      if (selectedLocalidade !== "all") payload.localidade_id = selectedLocalidade;

      const { data, error } = await proxyFetch<any>("get_dashboard_stats", payload);
      if (!error && data) {
        if (data.viaturas) {
          const viaturas = data.viaturas;
          processNotifications(viaturas);
          setStats({
            totalViaturas: viaturas.length,
            disponiveis: viaturas.filter((v: any) => v.status_operacional === "disponivel").length,
            empenhadas: viaturas.filter((v: any) => v.status_operacional === "empenhada").length,
            manutencao: viaturas.filter(
              (v: any) =>
                v.status_operacional === "manutencao" ||
                v.status_operacional === "inoperante"
            ).length,
          });
        }

        // Process tempo médio from proxy
        if (data.tempoMedioMinutos !== undefined && data.tempoMedioMinutos > 0) {
          const horas = Math.floor(data.tempoMedioMinutos / 60);
          const minutos = data.tempoMedioMinutos % 60;
          setTempoMedioEmpenho(`${horas}h ${minutos}min`);
        } else {
          setTempoMedioEmpenho("0h 0min");
        }

        // Process média km from proxy
        if (data.mediaKm !== undefined && data.mediaKm > 0) {
          setMediaKmPercorridos(data.mediaKm.toFixed(1));
        } else {
          setMediaKmPercorridos("0.0");
        }

        // Process divergencias from proxy
        if (data.divergenciasCount !== undefined) {
          setDivergenciasCount(data.divergenciasCount);
          setDivergenciasList(data.divergenciasList || []);
        } else {
          setDivergenciasCount(0);
          setDivergenciasList([]);
        }

        // Process sinistros from proxy
        if (data.sinistrosCount !== undefined) {
          setSinistrosCount(data.sinistrosCount);
        } else {
          setSinistrosCount(0);
        }

        // Process protocolos por dia from proxy
        if (data.protocolosPorDia) {
          const contagemPorDia: Record<string, number> = {};
          for (let i = 0; i < periodo; i++) {
            const dia = format(subDays(new Date(), periodo - i - 1), "dd/MM", { locale: ptBR });
            contagemPorDia[dia] = 0;
          }
          data.protocolosPorDia.forEach((p: any) => {
            const dia = format(new Date(p.data_hora_empenho), "dd/MM", { locale: ptBR });
            if (contagemPorDia[dia] !== undefined) {
              contagemPorDia[dia]++;
            }
          });
          const dadosGrafico = Object.entries(contagemPorDia).map(([data, quantidade]) => ({
            data,
            quantidade,
          }));
          setProtocolosPorDia(dadosGrafico);
        }
      }
      return;
    }

    const { data: viaturas } = await supabase
      .from("viaturas")
      .select("status_operacional, km_atual, proxima_revisao");

    if (viaturas) {
      processNotifications(viaturas);
      setStats({
        totalViaturas: viaturas.length,
        disponiveis: viaturas.filter((v) => v.status_operacional === "disponivel").length,
        empenhadas: viaturas.filter((v) => v.status_operacional === "empenhada").length,
        manutencao: viaturas.filter(
          (v) =>
            v.status_operacional === "manutencao" ||
            v.status_operacional === "inoperante"
        ).length,
      });
    }
  };

  const processNotifications = (viaturas: any[]) => {
    const warning = viaturas.filter((v) => {
      if (!v.proxima_revisao) return false;
      const diff = v.proxima_revisao - (v.km_atual || 0);
      return diff <= 500 && diff >= 0;
    });

    const overdue = viaturas.filter((v) => {
      if (!v.proxima_revisao) return false;
      return (v.km_atual || 0) > v.proxima_revisao;
    });

    if (warning.length > 0) {
      toast({
        title: "Atenção: Revisão Próxima",
        description: "Sua equipe tem viaturas próximo do período de revisão.",
        variant: "default",
        className: "bg-yellow-500 text-white border-none",
      });
    }

    if (overdue.length > 0) {
      toast({
        title: "Alerta: Revisão Atrasada",
        description: "Sua equipe tem viaturas com a revisão atrasada.",
        variant: "destructive",
      });
    }
  };

  const fetchProtocolosStats = async () => {
    // Skip if Keycloak user - already handled in fetchStats
    if (isKeycloakUser()) {
      return;
    }

    const dataInicio = startOfDay(subDays(new Date(), periodo));

    const { data: protocolos } = await supabase
      .from("protocolos_empenho")
      .select("data_hora_empenho")
      .gte("data_hora_empenho", dataInicio.toISOString());

    if (protocolos) {
      const contagemPorDia: Record<string, number> = {};

      for (let i = 0; i < periodo; i++) {
        const dia = format(subDays(new Date(), periodo - i - 1), "dd/MM", { locale: ptBR });
        contagemPorDia[dia] = 0;
      }

      protocolos.forEach((p) => {
        const dia = format(new Date(p.data_hora_empenho), "dd/MM", { locale: ptBR });
        if (contagemPorDia[dia] !== undefined) {
          contagemPorDia[dia]++;
        }
      });

      const dadosGrafico = Object.entries(contagemPorDia).map(([data, quantidade]) => ({
        data,
        quantidade,
      }));

      setProtocolosPorDia(dadosGrafico);
    }

    const { data: protocolosCompletos } = await supabase
      .from("protocolos_empenho")
      .select(`
        data_hora_empenho,
        protocolos_devolucao(data_hora_devolucao)
      `)
      .gte("data_hora_empenho", dataInicio.toISOString())
      .not("protocolos_devolucao", "is", null);

    if (protocolosCompletos && protocolosCompletos.length > 0) {
      let totalMinutos = 0;
      let count = 0;

      protocolosCompletos.forEach((p: any) => {
        if (p.protocolos_devolucao && p.protocolos_devolucao.length > 0) {
          const empenho = new Date(p.data_hora_empenho);
          const devolucao = new Date(p.protocolos_devolucao[0].data_hora_devolucao);
          const diffMinutos = Math.floor((devolucao.getTime() - empenho.getTime()) / (1000 * 60));

          if (diffMinutos > 0) {
            totalMinutos += diffMinutos;
            count++;
          }
        }
      });

      if (count > 0) {
        const mediaMinutos = Math.floor(totalMinutos / count);
        const horas = Math.floor(mediaMinutos / 60);
        const minutos = mediaMinutos % 60;
        setTempoMedioEmpenho(`${horas}h ${minutos}min`);
      }
    }

    const { data: checklistsEmpenho } = await supabase
      .from("checklists_veiculo")
      .select(`
        km_atual,
        protocolo_empenho_id,
        protocolos_empenho!inner(data_hora_empenho)
      `)
      .eq("tipo_checklist", "empenho")
      .gte("protocolos_empenho.data_hora_empenho", dataInicio.toISOString());

    const { data: checklistsDevolucao } = await supabase
      .from("checklists_veiculo")
      .select(`
        km_atual,
        protocolo_devolucao_id,
        protocolos_devolucao!inner(protocolo_empenho_id)
      `)
      .eq("tipo_checklist", "devolucao");

    if (checklistsEmpenho && checklistsDevolucao) {
      let totalKm = 0;
      let count = 0;

      checklistsEmpenho.forEach((empenho: any) => {
        const devolucao = checklistsDevolucao.find(
          (d: any) => d.protocolo_devolucao_id &&
            d.protocolos_devolucao?.protocolo_empenho_id === empenho.protocolo_empenho_id
        );

        if (devolucao && devolucao.km_atual > empenho.km_atual) {
          totalKm += devolucao.km_atual - empenho.km_atual;
          count++;
        }
      });

      if (count > 0) {
        const media = totalKm / count;
        setMediaKmPercorridos(media.toFixed(1));
      }
    }

    // Fetch divergencias for direct Supabase usage
    const { count: divCount } = await supabase
      .from('checklists_veiculo')
      .select('checklist_itens!inner(situacao)', { count: 'exact', head: true })
      .eq('tipo_checklist', 'devolucao')
      .in('checklist_itens.situacao', ['ausente', 'incompleto']);

    setDivergenciasCount(divCount || 0);

    const { data: divListResult } = await supabase
      .from('checklists_veiculo')
      .select(`
        id,
        created_at,
        checklist_itens!inner(situacao),
        protocolos_devolucao!inner (
          id,
          data_hora_devolucao,
          nome_agente,
          protocolos_empenho!inner (
            id,
            numero_protocolo,
            viaturas (prefixo, placa)
          )
        )
      `)
      .eq('tipo_checklist', 'devolucao')
      .in('checklist_itens.situacao', ['ausente', 'incompleto'])
      .order('created_at', { ascending: false })
      .limit(20);

    setDivergenciasList(
      (divListResult || []).map((d: any) => ({
        numero_protocolo: d.protocolos_devolucao?.protocolos_empenho?.numero_protocolo,
        data_hora_devolucao: d.protocolos_devolucao?.data_hora_devolucao,
        nome_agente: d.protocolos_devolucao?.nome_agente,
        viatura: d.protocolos_devolucao?.protocolos_empenho?.viaturas ?
          `${d.protocolos_devolucao.protocolos_empenho.viaturas.prefixo} - ${d.protocolos_devolucao.protocolos_empenho.viaturas.placa}` : 'N/A',
        protocolo_empenho_id: d.protocolos_devolucao?.protocolos_empenho?.id
      }))
    );
  };

  const statCards = [
    {
      title: "Total de Viaturas",
      value: stats.totalViaturas,
      icon: Car,
      color: "text-foreground",
      bgColor: "bg-muted",
    },
    {
      title: "Disponíveis",
      value: stats.disponiveis,
      icon: CheckCircle2,
      color: "text-success",
      bgColor: "bg-success/10",
    },
    {
      title: "Empenhadas",
      value: stats.empenhadas,
      icon: Clock,
      color: "text-warning",
      bgColor: "bg-warning/10",
    },
    {
      title: "Manutenção",
      value: stats.manutencao,
      icon: AlertTriangle,
      color: "text-danger",
      bgColor: "bg-danger/10",
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-foreground mb-2">Dashboard</h1>
        <p className="text-muted-foreground">
          Visão geral do sistema de gestão de viaturas
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-4 bg-muted/40 p-4 rounded-lg border">
        <div className="flex flex-col w-full sm:w-auto">
          <label className="text-xs text-muted-foreground font-medium mb-1">Localidade</label>
          <Popover open={openLocalidade} onOpenChange={setOpenLocalidade}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={openLocalidade}
                disabled={!isGestor}
                className="w-full sm:w-[250px] justify-between text-sm h-10 px-3 py-2"
              >
                <div className="flex-1 text-left truncate">
                  {selectedLocalidade === "all"
                    ? "Todas as Localidades"
                    : localidades.find((l) => l.id === selectedLocalidade)?.nome || "Localidade Desconhecida"}
                </div>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-full sm:w-[250px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Buscar localidade..." />
                <CommandList>
                  <CommandEmpty>Nenhuma localidade encontrada.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="all"
                      onSelect={() => {
                        setSelectedLocalidade("all");
                        setOpenLocalidade(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          selectedLocalidade === "all" ? "opacity-100" : "opacity-0"
                        )}
                      />
                      Todas as Localidades
                    </CommandItem>
                    {localidades.map((l) => (
                      <CommandItem
                        key={l.id}
                        value={l.nome}
                        onSelect={() => {
                          setSelectedLocalidade(l.id);
                          setOpenLocalidade(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            selectedLocalidade === l.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {l.nome}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>

        <div className="flex flex-col w-full sm:w-auto">
          <label className="text-xs text-muted-foreground font-medium mb-1">Equipe</label>
          <Popover open={openEquipe} onOpenChange={setOpenEquipe}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                role="combobox"
                aria-expanded={openEquipe}
                disabled={!isGestor}
                className="w-full sm:w-[250px] justify-between text-sm h-10 px-3 py-2"
              >
                <div className="flex-1 text-left truncate">
                  {selectedEquipe === "all"
                    ? "Todas as Equipes"
                    : equipes.find((e) => e.id === selectedEquipe)?.nome || "Equipe Desconhecida"}
                </div>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-full sm:w-[250px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Buscar equipe..." />
                <CommandList>
                  <CommandEmpty>Nenhuma equipe encontrada.</CommandEmpty>
                  <CommandGroup>
                    <CommandItem
                      value="all"
                      onSelect={() => {
                        setSelectedEquipe("all");
                        setOpenEquipe(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          selectedEquipe === "all" ? "opacity-100" : "opacity-0"
                        )}
                      />
                      Todas as Equipes
                    </CommandItem>
                    {equipes.filter(e => selectedLocalidade === "all" || true).map((e) => (
                      <CommandItem
                        key={e.id}
                        value={e.nome}
                        onSelect={() => {
                          setSelectedEquipe(e.id);
                          setOpenEquipe(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            selectedEquipe === e.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {e.nome}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        </div>
        {!isGestor && (
          <div className="mt-auto py-2 text-xs text-muted-foreground flex items-center w-full sm:w-auto">
            <span className="shrink-0 w-2 h-2 rounded-full bg-blue-500 mr-2"></span>
            Visão restrita à sua equipe e localidade
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {statCards.map((stat) => (
          <Card key={stat.title} className="hover:shadow-md transition-shadow">
            <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
              <CardTitle className="text-sm font-medium">
                {stat.title}
              </CardTitle>
              <div className={`p-2 rounded-lg ${stat.bgColor}`}>
                <stat.icon className={`w-4 h-4 ${stat.color}`} />
              </div>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stat.value}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 md:grid-cols-3 lg:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-sm font-medium">Tempo Médio de Empenho</CardTitle>
            <Clock className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{tempoMedioEmpenho}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Últimos {periodo} dias
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-sm font-medium">Média de KM Percorridos</CardTitle>
            <Gauge className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{mediaKmPercorridos} km</div>
            <p className="text-xs text-muted-foreground mt-1">
              Últimos {periodo} dias
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-sm font-medium">Protocolos com Divergências</CardTitle>
            <AlertTriangle className="w-4 h-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{divergenciasCount}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Itens ausentes/incompletos
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-sm font-medium">Viaturas por Status</CardTitle>
            <TrendingUp className="w-4 h-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs">Disponíveis</span>
              <span className="text-xs text-success font-bold">{stats.disponiveis}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs">Empenhadas</span>
              <span className="text-xs text-warning font-bold">{stats.empenhadas}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs">Manutenção</span>
              <span className="text-xs text-danger font-bold">{stats.manutencao}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2 space-y-0">
            <CardTitle className="text-sm font-medium">Sinistros</CardTitle>
            <AlertTriangle className="w-4 h-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{sinistrosCount}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Últimos {periodo} dias
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Lista de Protocolos com Divergências</CardTitle>
          <CardDescription>Últimos protocolos com itens ausentes, incompletos ou avariados no momento da devolução</CardDescription>
        </CardHeader>
        <CardContent>
          {divergenciasList && divergenciasList.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Protocolo</TableHead>
                  <TableHead>Data de Devolução</TableHead>
                  <TableHead>Viatura</TableHead>
                  <TableHead>Agente</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {divergenciasList.map((div, i) => (
                  <TableRow key={i}>
                    <TableCell className="font-medium">{div.numero_protocolo}</TableCell>
                    <TableCell>
                      {div.data_hora_devolucao ? format(new Date(div.data_hora_devolucao), "dd/MM/yyyy HH:mm", { locale: ptBR }) : '-'}
                    </TableCell>
                    <TableCell>{div.viatura}</TableCell>
                    <TableCell>{div.nome_agente}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex justify-center items-center py-8 text-muted-foreground bg-muted/20 border border-dashed rounded-md">
              Não há protocolos com divergência registrados.
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Protocolos por Dia</CardTitle>
              <CardDescription>Quantidade de protocolos registrados nos últimos {periodo} dias</CardDescription>
            </div>
            <select
              value={periodo}
              onChange={(e) => setPeriodo(Number(e.target.value))}
              className="text-sm border rounded-md px-3 py-1 bg-background"
            >
              <option value={7}>7 dias</option>
              <option value={30}>30 dias</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          {protocolosPorDia.length > 0 ? (
            <ChartContainer
              config={{
                quantidade: {
                  label: "Protocolos",
                  color: "hsl(var(--secondary))",
                },
              }}
              className="h-[300px] w-full"
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={protocolosPorDia}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis
                    dataKey="data"
                    className="text-xs"
                    tick={{ fill: "hsl(var(--foreground))" }}
                  />
                  <YAxis
                    className="text-xs"
                    tick={{ fill: "hsl(var(--foreground))" }}
                    allowDecimals={false}
                  />
                  <ChartTooltip content={<ChartTooltipContent />} />
                  <Bar
                    dataKey="quantidade"
                    fill="hsl(var(--secondary))"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          ) : (
            <div className="h-[300px] flex items-center justify-center text-muted-foreground">
              Sem dados para o período selecionado
            </div>
          )}
        </CardContent>
      </Card>
    </div >
  );
}
