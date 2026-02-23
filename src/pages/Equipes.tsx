import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Plus, Search, Edit, Trash2, Users, X, Car } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { isKeycloakUser, proxyFetch, getCurrentUserId } from "@/hooks/useProxyData";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useNavigate } from "react-router-dom";

interface Equipe {
    id: string;
    nome: string;
    equipe_membros: {
        user_id: string;
        user_name: string;
    }[];
    equipe_viaturas: {
        viatura_id: string;
        viaturas: {
            prefixo: string;
            placa: string;
            modelo: string;
        };
    }[];
}

interface UranusUser {
    id: string;
    name: string;
    email: string;
    login: string;
}

interface Viatura {
    id: string;
    prefixo: string;
    placa: string;
    modelo: string;
}

export default function Equipes() {
    const [equipes, setEquipes] = useState<Equipe[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState("");
    const [dialogOpen, setDialogOpen] = useState(false);
    const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
    const [selectedEquipe, setSelectedEquipe] = useState<Equipe | null>(null);
    const [isEditMode, setIsEditMode] = useState(false);
    const [canManage, setCanManage] = useState(false);
    const { toast } = useToast();
    const navigate = useNavigate();

    // Data for Selects
    const [uranusUsers, setUranusUsers] = useState<UranusUser[]>([]);
    const [viaturas, setViaturas] = useState<Viatura[]>([]);

    // Member Search & Pagination
    const [memberSearch, setMemberSearch] = useState("");
    const [memberPage, setMemberPage] = useState(0);
    const [memberLoading, setMemberLoading] = useState(false);
    const [memberHasMore, setMemberHasMore] = useState(true);

    // Form Data

    // Form Data
    const [nome, setNome] = useState("");
    const [selectedMembers, setSelectedMembers] = useState<UranusUser[]>([]);
    const [selectedViaturas, setSelectedViaturas] = useState<Viatura[]>([]);

    useEffect(() => {
        checkPermissions();
    }, []);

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
            fetchEquipes();
            fetchResources();
        } else {
            // If not allowed, maybe redirect? Or just show empty/loading
            setLoading(false);
            navigate("/");
            toast({
                variant: "destructive",
                title: "Acesso negado",
                description: "Você não tem permissão para acessar este módulo."
            });
        }
    };

    const fetchEquipes = async () => {
        setLoading(true);
        if (isKeycloakUser()) {
            const { data, error } = await proxyFetch<Equipe[]>("get_equipes");
            if (error) {
                toast({ variant: "destructive", title: "Erro ao carregar equipes", description: error.message });
            } else {
                setEquipes(data || []);
            }
        } else {
            // Direct Supabase fallback (mostly for dev if configured)
            // This module relies heavily on proxy-data for fetching all users and complex joins,
            // so direct supabase fetch might be complex to replicate exactly.
            // We'll stick to proxyFetch for consistency with implementation plan.
            // However, for direct Supabase auth users, we might need a similar RLS compliant query.
            // Since the plan emphasizes proxy-data updates, we assume proxyFetch is the way.
            // But wait, if I am logged in with Supabase Auth, proxyFetch works if I pass userId?
            // get_equipes requires isGestorOrAdmin check in proxy.
            // Let's rely on proxyFetch for everything here as per plan.
            const { data, error } = await proxyFetch<Equipe[]>("get_equipes");
            if (error) console.error(error);
            setEquipes(data || []);
        }
        setLoading(false);
    };

    const fetchMembers = async (page: number, search: string, append: boolean = false) => {
        setMemberLoading(true);
        const { data, error } = await proxyFetch<{ users: UranusUser[], total: number }>("get_uranus_users", {
            page,
            limit: 30,
            search
        });

        if (error) {
            console.error("Error fetching users", error);
            setMemberLoading(false);
            return;
        }

        if (data) {
            if (append) {
                setUranusUsers(prev => [...prev, ...data.users]);
            } else {
                setUranusUsers(data.users);
            }
            // If we got less than requested, no more pages
            setMemberHasMore(data.users.length === 30);
        }
        setMemberLoading(false);
    };

    const loadMoreMembers = () => {
        const nextPage = memberPage + 1;
        setMemberPage(nextPage);
        fetchMembers(nextPage, memberSearch, true);
    };

    // Debounced Search Effect
    useEffect(() => {
        const timer = setTimeout(() => {
            // Reset page on search change
            setMemberPage(0);
            fetchMembers(0, memberSearch, false);
        }, 500);

        return () => clearTimeout(timer);
    }, [memberSearch]); // Re-run when search changes

    const fetchResources = async () => {
        // Initial fetch handled by the above useEffect because memberSearch is "" initially.
        // We only fetch viaturas here.
        // BUT wait, useEffect runs on mount? Yes.
        // So we don't need to call fetchMembers here manually unless we want to control it strictly.
        // Let's leave viaturas here.

        // Fetch Viaturas
        const { data: viaturasData, error: viaturasError } = await proxyFetch<Viatura[]>("get_viaturas");
        if (viaturasData) setViaturas(viaturasData);
        if (viaturasError) console.error("Error fetching viaturas", viaturasError);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!nome.trim()) {
            toast({ variant: "destructive", title: "Erro", description: "O nome da equipe é obrigatório." });
            return;
        }

        const payload = {
            nome,
            membros: selectedMembers.map(u => ({ user_id: u.id, user_name: u.name })),
            viaturas: selectedViaturas.map(v => v.id)
        };

        if (isEditMode && selectedEquipe) {
            const { error } = await proxyFetch("update_equipe", { id: selectedEquipe.id, ...payload });
            if (error) {
                toast({ variant: "destructive", title: "Erro ao atualizar", description: error.message });
            } else {
                toast({ title: "Sucesso", description: "Equipe atualizada com sucesso." });
                setDialogOpen(false);
                fetchEquipes();
            }
        } else {
            const { error } = await proxyFetch("create_equipe", payload);
            if (error) {
                toast({ variant: "destructive", title: "Erro ao criar", description: error.message });
            } else {
                toast({ title: "Sucesso", description: "Equipe criada com sucesso." });
                setDialogOpen(false);
                fetchEquipes();
            }
        }
    };

    const handleEdit = (equipe: Equipe) => {
        setSelectedEquipe(equipe);
        setNome(equipe.nome);

        // Map existing members to User objects (finding matches in uranusUsers or creating temp objects)
        const members = equipe.equipe_membros.map(m => {
            const found = uranusUsers.find(u => u.id === m.user_id);
            return found || { id: m.user_id, name: m.user_name, email: "", login: "" };
        });
        setSelectedMembers(members);

        // Map existing viaturas
        const vs = equipe.equipe_viaturas.map(ev => {
            const found = viaturas.find(v => v.id === ev.viatura_id);
            return found || { id: ev.viatura_id, prefixo: ev.viaturas?.prefixo || 'Unknown', placa: ev.viaturas?.placa || '', modelo: ev.viaturas?.modelo || '' };
        });
        setSelectedViaturas(vs);

        setIsEditMode(true);
        setDialogOpen(true);
    };

    const resetForm = () => {
        setNome("");
        setSelectedMembers([]);
        setSelectedViaturas([]);
        setSelectedEquipe(null);
        setIsEditMode(false);
    };

    // Filter lists for commands
    // ...

    const filteredEquipes = equipes.filter(e => e.nome.toLowerCase().includes(searchTerm.toLowerCase()));

    const [syncLoading, setSyncLoading] = useState(false);

    const handleSyncUsers = async () => {
        setSyncLoading(true);
        toast({ title: "Sincronizando...", description: "Buscando usuários do Uranus..." });

        const { data, error } = await proxyFetch<{ success: boolean, count: number }>("sync_uranus_users");

        if (error) {
            toast({ variant: "destructive", title: "Erro na sincronização", description: error.message });
        } else {
            toast({ title: "Sucesso", description: `${data?.count || 0} usuários sincronizados.` });
            // Refresh member list
            setMemberPage(0);
            fetchMembers(0, memberSearch, false);
        }
        setSyncLoading(false);
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-foreground">Equipes</h1>
                    <p className="text-muted-foreground">Gerencie as equipes de trabalho</p>
                </div>
                {canManage && (
                    <div className="flex gap-2">
                        <Button
                            variant="outline"
                            onClick={handleSyncUsers}
                            disabled={syncLoading}
                        >
                            <Users className={`w-4 h-4 mr-2 ${syncLoading ? 'animate-spin' : ''}`} />
                            {syncLoading ? "Sincronizando..." : "Sincronizar Usuários"}
                        </Button>
                        <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) resetForm(); }}>
                            <DialogTrigger asChild>
                                <Button className="bg-secondary hover:bg-secondary/90 text-secondary-foreground">
                                    <Plus className="w-4 h-4 mr-2" />
                                    Criar Equipe
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                                <DialogHeader>
                                    <DialogTitle>{isEditMode ? "Editar Equipe" : "Nova Equipe"}</DialogTitle>
                                    <DialogDescription>
                                        Defina o nome, membros e viaturas da equipe.
                                    </DialogDescription>
                                </DialogHeader>
                                <form onSubmit={handleSubmit} className="space-y-6">
                                    <div className="space-y-2">
                                        <Label htmlFor="nome">Nome da Equipe</Label>
                                        <Input
                                            id="nome"
                                            value={nome}
                                            onChange={e => setNome(e.target.value)}
                                            placeholder="Ex: Equipe Alfa"
                                        />
                                    </div>

                                    <div className="space-y-2">
                                        <Label>Membros</Label>
                                        <Popover modal={true}>
                                            <PopoverTrigger asChild>
                                                <Button variant="outline" className="w-full justify-between">
                                                    Adicionar membro...
                                                    <Users className="ml-2 h-4 w-4 opacity-50" />
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-[400px] p-0" align="start">
                                                <div className="flex flex-col h-[300px]">
                                                    <div className="p-2 border-b">
                                                        <div className="relative">
                                                            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                                                            <Input
                                                                placeholder="Buscar usuário..."
                                                                className="pl-8"
                                                                value={memberSearch}
                                                                onChange={(e) => {
                                                                    setMemberSearch(e.target.value);
                                                                    // Debounce logic handled by useEffect on memberSearch
                                                                }}
                                                            />
                                                        </div>
                                                    </div>
                                                    <div className="flex-1 overflow-y-auto p-2 space-y-1">
                                                        {uranusUsers.length === 0 && !memberLoading && (
                                                            <div className="text-center text-sm text-muted-foreground py-4">
                                                                Nenhum usuário encontrado.
                                                            </div>
                                                        )}

                                                        {uranusUsers.map(user => {
                                                            const isSelected = selectedMembers.some(m => m.id === user.id);
                                                            return (
                                                                <div
                                                                    key={user.id}
                                                                    className={`flex items-center justify-between p-2 rounded-sm cursor-pointer hover:bg-accent text-sm ${isSelected ? 'opacity-50' : ''}`}
                                                                    onClick={() => {
                                                                        if (!isSelected) {
                                                                            setSelectedMembers([...selectedMembers, user]);
                                                                        }
                                                                    }}
                                                                >
                                                                    <div>
                                                                        <div className="font-medium">{user.name}</div>
                                                                        <div className="text-xs text-muted-foreground">{user.login}</div>
                                                                    </div>
                                                                    {isSelected && <Badge variant="secondary" className="text-[10px]">Adicionado</Badge>}
                                                                </div>
                                                            );
                                                        })}

                                                        {memberLoading && (
                                                            <div className="flex justify-center py-2">
                                                                <Users className="h-4 w-4 animate-spin text-muted-foreground" />
                                                            </div>
                                                        )}

                                                        {!memberLoading && memberHasMore && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="w-full text-xs text-muted-foreground"
                                                                onClick={loadMoreMembers}
                                                            >
                                                                Carregar mais
                                                            </Button>
                                                        )}
                                                    </div>
                                                </div>
                                            </PopoverContent>
                                        </Popover>
                                        <div className="flex flex-wrap gap-2 mt-2">
                                            {selectedMembers.map(m => (
                                                <Badge key={m.id} variant="secondary" className="flex items-center gap-1">
                                                    {m.name}
                                                    <X
                                                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                                                        onClick={() => setSelectedMembers(selectedMembers.filter(x => x.id !== m.id))}
                                                    />
                                                </Badge>
                                            ))}
                                        </div>
                                    </div>

                                    <div className="space-y-2">
                                        <Label>Viaturas</Label>
                                        <Popover>
                                            <PopoverTrigger asChild>
                                                <Button variant="outline" className="w-full justify-between">
                                                    Adicionar viatura...
                                                    <Car className="ml-2 h-4 w-4 opacity-50" />
                                                </Button>
                                            </PopoverTrigger>
                                            <PopoverContent className="w-[400px] p-0" align="start">
                                                <Command>
                                                    <CommandInput placeholder="Buscar viatura..." />
                                                    <CommandList>
                                                        <CommandEmpty>Nenhuma viatura encontrada.</CommandEmpty>
                                                        <CommandGroup className="max-h-64 overflow-y-auto">
                                                            {viaturas
                                                                .filter(v => !selectedViaturas.find(sv => sv.id === v.id))
                                                                .map(v => (
                                                                    <CommandItem
                                                                        key={v.id}
                                                                        onSelect={() => {
                                                                            setSelectedViaturas([...selectedViaturas, v]);
                                                                        }}
                                                                    >
                                                                        {v.prefixo} - {v.modelo}
                                                                    </CommandItem>
                                                                ))}
                                                        </CommandGroup>
                                                    </CommandList>
                                                </Command>
                                            </PopoverContent>
                                        </Popover>
                                        <div className="flex flex-wrap gap-2 mt-2">
                                            {selectedViaturas.map(v => (
                                                <Badge key={v.id} variant="secondary" className="flex items-center gap-1">
                                                    {v.prefixo}
                                                    <X
                                                        className="h-3 w-3 cursor-pointer hover:text-destructive"
                                                        onClick={() => setSelectedViaturas(selectedViaturas.filter(x => x.id !== v.id))}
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
                    </div>
                )}
            </div>

            <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input
                    placeholder="Buscar equipes..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10 max-w-sm"
                />
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredEquipes.map((equipe) => (
                    <Card key={equipe.id} className="hover:shadow-md transition-shadow">
                        <CardHeader className="pb-2">
                            <div className="flex justify-between items-start">
                                <CardTitle>{equipe.nome}</CardTitle>
                                {canManage && (
                                    <Button variant="ghost" size="icon" onClick={() => handleEdit(equipe)}>
                                        <Edit className="h-4 w-4" />
                                    </Button>
                                )}
                            </div>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            <div>
                                <p className="text-sm font-medium text-muted-foreground mb-1 flex items-center gap-1">
                                    <Users className="h-3 w-3" /> Membros ({equipe.equipe_membros.length})
                                </p>
                                <div className="flex flex-wrap gap-1">
                                    {equipe.equipe_membros.slice(0, 3).map(m => (
                                        <Badge key={m.user_id} variant="outline" className="text-xs">{m.user_name}</Badge>
                                    ))}
                                    {equipe.equipe_membros.length > 3 && (
                                        <Badge variant="outline" className="text-xs">+{equipe.equipe_membros.length - 3}</Badge>
                                    )}
                                </div>
                            </div>
                            <div>
                                <p className="text-sm font-medium text-muted-foreground mb-1 flex items-center gap-1">
                                    <Car className="h-3 w-3" /> Viaturas ({equipe.equipe_viaturas.length})
                                </p>
                                <div className="flex flex-wrap gap-1">
                                    {equipe.equipe_viaturas.slice(0, 3).map(ev => (
                                        <Badge key={ev.viatura_id} variant="outline" className="text-xs">{ev.viaturas?.prefixo}</Badge>
                                    ))}
                                    {equipe.equipe_viaturas.length > 3 && (
                                        <Badge variant="outline" className="text-xs">+{equipe.equipe_viaturas.length - 3}</Badge>
                                    )}
                                </div>
                            </div>
                        </CardContent>
                    </Card>
                ))}
            </div>

            {filteredEquipes.length === 0 && !loading && (
                <div className="text-center py-12 text-muted-foreground">
                    Nenhuma equipe encontrada
                </div>
            )}
        </div>
    );
}
