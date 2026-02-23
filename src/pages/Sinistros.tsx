import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { proxyFetch } from "@/hooks/useProxyData";
import { Loader2, Plus, Upload, X } from "lucide-react";

interface Sinistro {
    id: string;
    protocolos_empenho: { numero_protocolo: string };
    descricao: string;
    created_at: string;
    fotos_sinistro: { url_foto: string }[];
}

export default function Sinistros() {
    const [sinistros, setSinistros] = useState<Sinistro[]>([]);
    const [loading, setLoading] = useState(true);
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const { toast } = useToast();

    // Form State
    const [numeroProtocolo, setNumeroProtocolo] = useState("");
    const [descricao, setDescricao] = useState("");
    const [photos, setPhotos] = useState<File[]>([]);
    const [uploading, setUploading] = useState(false);

    const fetchSinistros = async () => {
        setLoading(true);
        const { data, error } = await proxyFetch<Sinistro[]>("get_sinistros", {});
        if (error) {
            toast({
                variant: "destructive",
                title: "Erro ao carregar sinistros",
                description: error.message,
            });
        } else {
            setSinistros(data || []);
        }
        setLoading(false);
    };

    useEffect(() => {
        fetchSinistros();
    }, []);

    const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.files) {
            const newPhotos = Array.from(e.target.files);
            if (photos.length + newPhotos.length > 4) {
                toast({
                    variant: "destructive",
                    title: "Limite excedido",
                    description: "Você pode adicionar no máximo 4 fotos.",
                });
                return;
            }
            setPhotos([...photos, ...newPhotos]);
        }
    };

    const removePhoto = (index: number) => {
        setPhotos(photos.filter((_, i) => i !== index));
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!numeroProtocolo || !descricao) {
            toast({
                variant: "destructive",
                title: "Campos obrigatórios",
                description: "Preencha o número do protocolo e a descrição.",
            });
            return;
        }

        if (photos.length === 0) {
            toast({
                variant: "destructive",
                title: "Foto obrigatória",
                description: "Adicione pelo menos uma foto do sinistro.",
            });
            return;
        }

        setUploading(true);

        try {
            // 1. Upload Photos
            const uploadedPhotos: { url_foto: string }[] = [];

            for (const photo of photos) {
                const fileExt = photo.name.split('.').pop();
                const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
                const filePath = `sinistros/${fileName}`;

                // Get signed URL
                const { data: signedData, error: signedError } = await proxyFetch<any>("create_signed_upload_url", {
                    bucket: "fotos-checklist", // Using existing bucket for now, ideally create a new one 'fotos-sinistro'
                    path: filePath
                });

                if (signedError) throw signedError;

                // Upload to Supabase Storage
                const uploadResponse = await fetch(signedData.signedUrl, {
                    method: 'PUT',
                    body: photo,
                    headers: {
                        'Content-Type': photo.type
                    }
                });

                if (!uploadResponse.ok) throw new Error("Erro ao fazer upload da imagem");

                // Public URL (assuming bucket is public or we store the path)
                // For simplicity reusing the logic from Checklist, constructing public URL
                const publicUrl = `https://scvjvglrzriqkirpotxq.supabase.co/storage/v1/object/public/fotos-checklist/${filePath}`;
                uploadedPhotos.push({ url_foto: publicUrl });
            }

            // 2. Create Sinistro
            const { error: createError } = await proxyFetch("create_sinistro", {
                numero_protocolo: numeroProtocolo,
                descricao,
                photos: uploadedPhotos
            });

            if (createError) throw createError;

            toast({
                title: "Sinistro registrado!",
                description: "O sinistro foi registrado com sucesso.",
            });

            setIsDialogOpen(false);
            setNumeroProtocolo("");
            setDescricao("");
            setPhotos([]);
            fetchSinistros();

        } catch (error: any) {
            toast({
                variant: "destructive",
                title: "Erro ao registrar sinistro",
                description: error.message || "Ocorreu um erro inesperado.",
            });
        } finally {
            setUploading(false);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <h1 className="text-3xl font-bold tracking-tight">Sinistros</h1>
                <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
                    <DialogTrigger asChild>
                        <Button className="bg-secondary hover:bg-secondary/90 text-secondary-foreground">
                            <Plus className="mr-2 h-4 w-4" /> Registrar Sinistro
                        </Button>
                    </DialogTrigger>
                    <DialogContent className="max-w-lg">
                        <DialogHeader>
                            <DialogTitle>Registrar Novo Sinistro</DialogTitle>
                            <DialogDescription>
                                Informe o número do protocolo e detalhes do incidente.
                            </DialogDescription>
                        </DialogHeader>
                        <form onSubmit={handleSubmit} className="space-y-4">
                            <div className="space-y-2">
                                <Label htmlFor="protocolo">Número do Protocolo *</Label>
                                <Input
                                    id="protocolo"
                                    value={numeroProtocolo}
                                    onChange={(e) => setNumeroProtocolo(e.target.value)}
                                    placeholder="Ex: 20240001"
                                    required
                                />
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="descricao">Descrição do Ocorrido *</Label>
                                <Textarea
                                    id="descricao"
                                    value={descricao}
                                    onChange={(e) => setDescricao(e.target.value)}
                                    placeholder="Descreva detalhadamente o que aconteceu..."
                                    required
                                    rows={4}
                                />
                            </div>

                            <div className="space-y-2">
                                <Label>Galeria de Provas (Mín. 1, Máx. 4)</Label>
                                <div className="grid grid-cols-4 gap-2">
                                    {photos.map((photo, index) => (
                                        <div key={index} className="relative aspect-square bg-muted rounded-md overflow-hidden">
                                            <img
                                                src={URL.createObjectURL(photo)}
                                                alt={`Preview ${index + 1}`}
                                                className="w-full h-full object-cover"
                                            />
                                            <button
                                                type="button"
                                                onClick={() => removePhoto(index)}
                                                className="absolute top-1 right-1 bg-black/50 text-white rounded-full p-0.5 hover:bg-black/70"
                                            >
                                                <X className="h-3 w-3" />
                                            </button>
                                        </div>
                                    ))}
                                    {photos.length < 4 && (
                                        <label className="flex flex-col items-center justify-center aspect-square border-2 border-dashed rounded-md cursor-pointer hover:bg-muted/50">
                                            <Upload className="h-6 w-6 text-muted-foreground" />
                                            <span className="text-xs text-muted-foreground mt-1">Add Foto</span>
                                            <input
                                                type="file"
                                                accept="image/*"
                                                capture="environment"
                                                className="hidden"
                                                onChange={handlePhotoUpload}
                                            />
                                        </label>
                                    )}
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-4">
                                <Button type="button" variant="ghost" onClick={() => setIsDialogOpen(false)}>
                                    Cancelar
                                </Button>
                                <Button type="submit" disabled={uploading}>
                                    {uploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                                    Registrar
                                </Button>
                            </div>
                        </form>
                    </DialogContent>
                </Dialog>
            </div>

            {loading ? (
                <div className="flex justify-center p-8">
                    <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
            ) : sinistros.length === 0 ? (
                <Card>
                    <CardContent className="flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
                        <p>Nenhum sinistro registrado.</p>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {sinistros.map((sinistro) => (
                        <Card key={sinistro.id}>
                            <CardHeader>
                                <CardTitle className="text-lg">
                                    Protocolo: {sinistro.protocolos_empenho?.numero_protocolo || "N/A"}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="space-y-3">
                                <p className="text-sm text-muted-foreground line-clamp-3">
                                    {sinistro.descricao}
                                </p>
                                {sinistro.fotos_sinistro?.length > 0 && (
                                    <div className="grid grid-cols-4 gap-1">
                                        {sinistro.fotos_sinistro.slice(0, 4).map((foto, i) => (
                                            <div key={i} className="aspect-square bg-muted rounded bg-cover bg-center" style={{ backgroundImage: `url(${foto.url_foto})` }} />
                                        ))}
                                    </div>
                                )}
                                <div className="text-xs text-muted-foreground pt-2">
                                    Registrado em: {new Date(sinistro.created_at).toLocaleDateString()}
                                </div>
                            </CardContent>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
