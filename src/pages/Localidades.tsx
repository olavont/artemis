import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Plus, Search, Edit, Trash2, MapPin, X, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { isKeycloakUser, proxyFetch, getCurrentUserId } from "@/hooks/useProxyData";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useNavigate } from "react-router-dom";

interface Equipe {
    id: string;
    nome: string;
}

interface Localidade {
    id: string;
    nome: string;
    endereco: string;
    uf: string;
    cidade: string;
    tenant: string;
    localidade_equipes: {
        equipe_id: string;
        equipes: {
            id: string;
            nome: string;
        };
    }[];
}

interface UF {
    id: number;
    sigla: string;
    nome: string;
}

interface Cidade {
    id: number;
    nome: string;
}

export default function Localidades() {
    const [localidades, setLocalidades] = useState<Localidade[]>([]);
    const [equipes, setEquipes] = useState<Equipe[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");

    // Dialog & Form State
    const [dialogOpen, setDialogOpen] = useState(false);
    const [isEditMode, setIsEditMode] = useState(false);
    const [selectedLocalidade, setSelectedLocalidade] = useState<Localidade | null>(null);
    const [canManage, setCanManage] = useState(false);

    const [nome, setNome] = useState("");
    const [endereco, setEndereco] = useState("");
    const [uf, setUf] = useState("");
    const [cidade, setCidade] = useState("");
    const [selectedEquipes, setSelectedEquipes] = useState<Equipe[]>([]);

    // IBGE State
    const [ufs, setUfs] = useState<UF[]>([]);
    const [cidades, setCidades] = useState<Cidade[]>([]);

    const { toast } = useToast();
    const navigate = useNavigate();

    useEffect(() => {
        checkPermissions();
        fetchUFs();
    }, []);

    useEffect(() => {
        if (uf) {
            fetchCidades(uf);
        } else {
            setCidades([]);
        }
    }, [uf]);

    const checkPermissions = async () => {
        const userId = await getCurrentUserId();
        if (!userId) return;

        let isAllowed = false;

        if (isKeycloakUser()) {
            const { data } = await proxyFetch<any>("get_my_profile");
            if (data && (data.perfil === "gestor" || data.perfil === "admin")) {
                isAllowed = true;
            }
        } else {
            const { data } = await supabase
                .from("profiles")
                .select("perfil")
                .eq("id", userId)
                .single();
            if (data && (data.perfil === "gestor" || data.perfil === "admin")) {
                isAllowed = true;
            }
        }

        if (isAllowed) {
            setCanManage(true);
            fetchInitialData();
        } else {
            setLoading(false);
            navigate("/");
            toast({
                variant: "destructive",
                title: "Acesso negado",
                description: "Você não tem permissão para acessar este módulo."
            });
        }
    };

    const fetchInitialData = async () => {
        setLoading(true);
        // Fetch Localidades
        const { data: locData, error: locError } = await proxyFetch<Localidade[]>("get_localidades");
        if (locError) {
            toast({ variant: "destructive", title: "Erro", description: locError.message });
        } else {
            setLocalidades(locData || []);
        }

        // Fetch Equipes for select
        const { data: eqData, error: eqError } = await proxyFetch<Equipe[]>("get_equipes");
        if (!eqError && eqData) {
            setEquipes(eqData);
        }

        setLoading(false);
    };

    const fetchUFs = async () => {
        try {
            const res = await fetch("https://servicodados.ibge.gov.br/api/v1/localidades/estados?orderBy=nome");
            const data = await res.json();
            setUfs(data);
        } catch (error) {
            console.error("Failed to fetch UFs", error);
        }
    };

    const fetchCidades = async (siglaUf: string) => {
        try {
            const res = await fetch(`https://servicodados.ibge.gov.br/api/v1/localidades/estados/${siglaUf}/municipios?orderBy=nome`);
            const data = await res.json();
            setCidades(data);
        } catch (error) {
            console.error("Failed to fetch Cidades", error);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!nome.trim() || !uf || !cidade) {
            toast({ variant: "destructive", title: "Erro", description: "Nome, UF e Cidade são obrigatórios." });
            return;
        }

        const payload = {
            nome,
            endereco,
            uf,
            cidade,
            equipes: selectedEquipes.map(e => e.id)
        };

        if (isEditMode && selectedLocalidade) {
            const { error } = await proxyFetch("update_localidade", { id: selectedLocalidade.id, ...payload });
            if (error) {
                toast({ variant: "destructive", title: "Erro ao atualizar", description: error.message });
            } else {
                toast({ title: "Sucesso", description: "Localidade atualizada com sucesso." });
                setDialogOpen(false);
                fetchInitialData();
            }
        } else {
            const { error } = await proxyFetch("create_localidade", payload);
            if (error) {
                toast({ variant: "destructive", title: "Erro ao criar", description: error.message });
            } else {
                toast({ title: "Sucesso", description: "Localidade criada com sucesso." });
                setDialogOpen(false);
                fetchInitialData();
            }
        }
    };

    const handleDelete = async (id: string) => {
        if (!confirm("Tem certeza que deseja excluir esta localidade?")) return;

        const { error } = await proxyFetch("delete_localidade", { id });
        if (error) {
            toast({ variant: "destructive", title: "Erro ao excluir", description: error.message });
        } else {
            toast({ title: "Sucesso", description: "Localidade excluída com sucesso." });
            fetchInitialData();
        }
    };

    const handleEdit = (localidade: Localidade) => {
        setSelectedLocalidade(localidade);
        setNome(localidade.nome);
        setEndereco(localidade.endereco || "");
        setUf(localidade.uf);
        setCidade(localidade.cidade);

        // Map existing equipes
        const mappedEquipes = (localidade.localidade_equipes || []).map(le => ({
            id: le.equipe_id,
            nome: le.equipes?.nome || "Equipe"
        }));
        setSelectedEquipes(mappedEquipes);

        setIsEditMode(true);
        setDialogOpen(true);
    };

    const resetForm = () => {
        setNome("");
        setEndereco("");
        setUf("");
        setCidade("");
        setSelectedEquipes([]);
        setSelectedLocalidade(null);
        setIsEditMode(false);
    };

    const filteredLocalidades = localidades.filter(l => l.nome.toLowerCase().includes(searchTerm.toLowerCase()) || l.cidade?.toLowerCase().includes(searchTerm.toLowerCase()));

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-foreground">Localidades</h1>
                    <p className="text-muted-foreground">Gerencie as localidades e endereços de atuação</p>
                </div>
                {canManage && (
                    <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
                        <DialogTrigger asChild>
                            <Button className="bg-secondary hover:bg-secondary/90 text-secondary-foreground">
                                <Plus className="w-4 h-4 mr-2" />
                                Nova Localidade
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                            <DialogHeader>
                                <DialogTitle>{isEditMode ? "Editar Localidade" : "Nova Localidade"}</DialogTitle>
                                <DialogDescription>
                                    Defina o nome, endereço e equipes vinculadas a esta localidade.
                                </DialogDescription>
                            </DialogHeader>
                            <form onSubmit={handleSubmit} className="space-y-4">
                                <div className="space-y-2">
                                    <Label htmlFor="nome">Nome da Localidade</Label>
                                    <Input
                                        id="nome"
                                        value={nome}
                                        onChange={e => setNome(e.target.value)}
                                        placeholder="Ex: Base Sul"
                                        required
                                    />
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="endereco">Endereço</Label>
                                    <Input
                                        id="endereco"
                                        value={endereco}
                                        onChange={e => setEndereco(e.target.value)}
                                        placeholder="Ex: Rua das Flores, 123"
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label htmlFor="uf">UF</Label>
                                        <Select value={uf} onValueChange={setUf}>
                                            <SelectTrigger>
                                                <SelectValue placeholder="Selecione..." />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {ufs.map(estado => (
                                                    <SelectItem key={estado.id} value={estado.sigla}>{estado.sigla} - {estado.nome}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="cidade">Cidade</Label>
                                        <Select value={cidade} onValueChange={setCidade} disabled={!uf}>
                                            <SelectTrigger>
                                                <SelectValue placeholder={cidades.length > 0 ? "Selecione..." : "Aguardando UF"} />
                                            </SelectTrigger>
                                            <SelectContent>
                                                {cidades.map(cid => (
                                                    <SelectItem key={cid.id} value={cid.nome}>{cid.nome}</SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label>Equipes Vinculadas</Label>
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant="outline" className="w-full justify-between">
                                                Adicionar equipe...
                                                <Users className="ml-2 h-4 w-4 opacity-50" />
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[400px] p-0" align="start">
                                            <Command>
                                                <CommandInput placeholder="Buscar equipe..." />
                                                <CommandList>
                                                    <CommandEmpty>Nenhuma equipe encontrada.</CommandEmpty>
                                                    <CommandGroup className="max-h-64 overflow-y-auto">
                                                        {equipes
                                                            .filter(e => !selectedEquipes.find(se => se.id === e.id))
                                                            .map(e => (
                                                                <CommandItem
                                                                    key={e.id}
                                                                    onSelect={() => {
                                                                        setSelectedEquipes([...selectedEquipes, e]);
                                                                    }}
                                                                >
                                                                    {e.nome}
                                                                </CommandItem>
                                                            ))}
                                                    </CommandGroup>
                                                </CommandList>
                                            </Command>
                                        </PopoverContent>
                                    </Popover>
                                    <div className="flex flex-wrap gap-2 mt-2">
                                        {selectedEquipes.map(e => (
                                            <Badge key={e.id} variant="secondary" className="flex items-center gap-1">
                                                {e.nome}
                                                <X
                                                    className="h-3 w-3 cursor-pointer hover:text-destructive"
                                                    onClick={() => setSelectedEquipes(selectedEquipes.filter(x => x.id !== e.id))}
                                                />
                                            </Badge>
                                        ))}
                                    </div>
                                </div>

                                <div className="flex justify-end gap-2 pt-4">
                                    <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
                                    <Button type="submit" className="bg-secondary text-secondary-foreground hover:bg-secondary/90">Salvar</Button>
                                </div>
                            </form>
                        </DialogContent>
                    </Dialog>
                )}
            </div>

            <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                    placeholder="Buscar locais..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 max-w-sm"
                />
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredLocalidades.map((localidade) => (
                    <Card key={localidade.id} className="hover:shadow-md transition-shadow">
                        <CardHeader className="pb-2">
                            <div className="flex justify-between items-start">
                                <CardTitle className="flex items-center gap-2">
                                    <MapPin className="h-5 w-5 text-muted-foreground" />
                                    {localidade.nome}
                                </CardTitle>
                                {canManage && (
                                    <div className="flex gap-1">
                                        <Button variant="ghost" size="icon" onClick={() => handleEdit(localidade)}>
                                            <Edit className="h-4 w-4" />
                                        </Button>
                                        <Button variant="ghost" size="icon" onClick={() => handleDelete(localidade.id)}>
                                            <Trash2 className="h-4 w-4 text-destructive" />
                                        </Button>
                                    </div>
                                )}
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div className="text-sm">
                                <p className="text-muted-foreground">{localidade.endereco || "Sem endereço cadastrado"}</p>
                                <p className="font-medium mt-1">{localidade.cidade} - {localidade.uf}</p>
                            </div>
                            <div>
                                <p className="text-sm font-medium text-muted-foreground mb-1 flex items-center gap-1">
                                    <Users className="h-3 w-3" /> Equipes ({localidade.localidade_equipes?.length || 0})
                                </p>
                                <div className="flex flex-wrap gap-1">
                                    {(localidade.localidade_equipes || []).slice(0, 3).map(le => (
                                        <Badge key={le.equipe_id} variant="outline" className="text-xs">{le.equipes?.nome}</Badge>
                                    ))}
                                    {(localidade.localidade_equipes || []).length > 3 && (
                                        <Badge variant="outline" className="text-xs">+{(localidade.localidade_equipes || []).length - 3}</Badge>
                                    )}
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>

            {filteredLocalidades.length === 0 && !loading && (
                <div className="text-center py-12 text-muted-foreground">
                    Nenhuma localidade encontrada
                </div>
            )}
        </div>
    );
}
