"use client";

import React, { useState, useEffect } from "react";
import { Loader2, Plus, Trash2, Edit2, CheckCircle2, Ticket } from "lucide-react";
import { toast } from "sonner";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type DiscountCode = {
  id: string;
  code: string;
  discount: number;
  type: string;
  active: boolean;
  expiresAt: string | null;
  usageLimit: number | null;
  usageCount: number;
};

export default function DiscountCodesManager() {
  const [codes, setCodes] = useState<DiscountCode[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Form state
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [discount, setDiscount] = useState("");
  const [type, setType] = useState("percentage");
  const [active, setActive] = useState(true);
  const [expiresAt, setExpiresAt] = useState("");
  const [usageLimit, setUsageLimit] = useState("");

  const fetchCodes = async () => {
    try {
      const res = await fetch("/api/admin/discount-codes");
      if (res.ok) {
        const data = await res.json();
        setCodes(data);
      }
    } catch (error) {
      console.error("Failed to fetch discount codes", error);
      toast.error("Kunne ikke laste inn rabattkoder");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCodes();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setCode("");
    setDiscount("");
    setType("percentage");
    setActive(true);
    setExpiresAt("");
    setUsageLimit("");
  };

  const handleOpenEdit = (c: DiscountCode) => {
    setEditingId(c.id);
    setCode(c.code);
    setDiscount(c.discount.toString());
    setType(c.type);
    setActive(c.active);
    setExpiresAt(c.expiresAt ? new Date(c.expiresAt).toISOString().split('T')[0] : "");
    setUsageLimit(c.usageLimit ? c.usageLimit.toString() : "");
    setIsOpen(true);
  };

  const handleSave = async () => {
    if (!code || !discount) {
      toast.error("Kode og rabatt er påkrevd");
      return;
    }

    try {
      const payload = {
        code,
        discount: parseFloat(discount),
        type,
        active,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        usageLimit: usageLimit ? parseInt(usageLimit) : null,
      };

      const url = editingId 
        ? `/api/admin/discount-codes/${editingId}` 
        : `/api/admin/discount-codes`;
      
      const res = await fetch(url, {
        method: editingId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        toast.success(editingId ? "Oppdatert!" : "Opprettet!");
        setIsOpen(false);
        resetForm();
        fetchCodes();
      } else {
        const data = await res.json();
        toast.error(data.error || "Noe gikk galt");
      }
    } catch (error) {
      toast.error("En feil oppstod");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Er du sikker på at du vil slette denne koden?")) return;
    
    try {
      const res = await fetch(`/api/admin/discount-codes/${id}`, {
        method: "DELETE"
      });
      if (res.ok) {
        toast.success("Slettet");
        fetchCodes();
      } else {
        toast.error("Kunne ikke slette koden");
      }
    } catch (error) {
      toast.error("En feil oppstod");
    }
  };

  const toggleActive = async (id: string, currentActive: boolean) => {
    try {
      const res = await fetch(`/api/admin/discount-codes/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !currentActive })
      });
      if (res.ok) {
        fetchCodes();
      }
    } catch (error) {
      toast.error("Kunne ikke endre status");
    }
  };

  if (loading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin w-6 h-6 text-zinc-500" /></div>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <h2 className="text-xl font-medium text-zinc-200 flex items-center gap-2">
          <Ticket className="w-5 h-5 text-zinc-300" />
          Rabattkoder
        </h2>
        
        <Dialog open={isOpen} onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) resetForm();
        }}>
          <DialogTrigger className="apple-press inline-flex h-10 items-center justify-center whitespace-nowrap rounded-full px-4 py-2 text-xs sm:text-sm font-semibold transition-colors bg-white hover:bg-zinc-200 text-black cursor-pointer">
            <Plus className="w-4 h-4 mr-1.5" /> Ny kode
          </DialogTrigger>
          <DialogContent className="bg-zinc-950 border-zinc-800 text-zinc-200 max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingId ? "Rediger" : "Opprett ny"} rabattkode</DialogTitle>
            </DialogHeader>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Kode (f.eks. SOMMER25)</Label>
                  <Input value={code} onChange={e => setCode(e.target.value.toUpperCase())} className="bg-zinc-900 border-zinc-800 uppercase text-base sm:text-sm" />
                </div>
                <div className="space-y-2 flex flex-col justify-end">
                  <div className="flex items-center space-x-2 h-10">
                    <input type="checkbox" id="active-mode" checked={active} onChange={(e) => setActive(e.target.checked)} className="w-4 h-4 rounded border-zinc-800 bg-zinc-900 accent-white text-white" />
                    <Label htmlFor="active-mode">Aktiv</Label>
                  </div>
                </div>
              </div>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Rabatt Mengde</Label>
                  <Input type="number" value={discount} onChange={e => setDiscount(e.target.value)} className="bg-zinc-900 border-zinc-800 text-base sm:text-sm" />
                </div>
                <div className="space-y-2">
                  <Label>Type</Label>
                  <Select value={type} onValueChange={(val) => setType(val as string)}>
                    <SelectTrigger className="bg-zinc-900 border-zinc-800 text-base sm:text-sm">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="bg-zinc-900 border-zinc-800 text-zinc-200">
                      <SelectItem value="percentage">Prosent (%)</SelectItem>
                      <SelectItem value="fixed">Fast beløp (NOK)</SelectItem>
                      <SelectItem value="fixed_per_person">Fast sum pr person (NOK)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                <div className="space-y-2 min-w-0">
                  <Label>Bruksgrense (valgfritt)</Label>
                  <Input type="number" placeholder="F.eks. 100" value={usageLimit} onChange={e => setUsageLimit(e.target.value)} className="w-full min-w-0 max-w-full bg-zinc-900 border-zinc-800 text-base sm:text-sm" />
                </div>
                <div className="space-y-2 min-w-0">
                  <Label>Utløpsdato (valgfritt)</Label>
                  <Input type="date" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} className="w-full min-w-0 max-w-full min-h-[40px] bg-zinc-900 border-zinc-800 text-base sm:text-sm" />
                </div>
              </div>

              <div className="pt-4 flex justify-end">
                <Button onClick={handleSave} className="apple-press bg-white hover:bg-zinc-200 text-black font-semibold">
                  Lagre kode
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid gap-4">
        {codes.length === 0 ? (
          <div className="apple-surface text-center p-12 rounded-2xl text-zinc-400 text-sm">
            Ingen rabattkoder opprettet enda.
          </div>
        ) : (
          <>
            {/* Mobile Cards (md:hidden) */}
            <div className="md:hidden space-y-2.5">
              {codes.map(c => (
                <div key={c.id} className="apple-surface-card rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-sm text-white truncate">{c.code}</span>
                      <span className="bg-white/[0.08] text-zinc-200 border border-white/[0.12] px-2 py-0.5 rounded text-xs font-semibold shrink-0 tabular-nums">
                        {c.type === 'percentage' ? `${c.discount}%` : c.type === 'fixed_per_person' ? `${c.discount} kr/pers` : `${c.discount} kr`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleActive(c.id, c.active)}
                      className={`apple-press px-2.5 py-1 rounded-full text-[11px] font-semibold shrink-0 cursor-pointer ${
                        c.active ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {c.active ? "Aktiv" : "Deaktivert"}
                    </button>
                  </div>

                  <div className="flex items-center justify-between text-xs text-zinc-400 tabular-nums">
                    <span>Brukt: {c.usageCount}{c.usageLimit ? ` / ${c.usageLimit}` : ' / ∞'}</span>
                    <span>Utløper: {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('no-NO') : 'Aldri'}</span>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-white/[0.06]">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(c)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] text-zinc-200 text-xs font-medium cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Rediger
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(c.id)}
                      className="apple-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-xs font-medium cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Slett
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (hidden md:block) */}
            <div className="hidden md:block apple-surface rounded-2xl overflow-hidden w-full">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm whitespace-nowrap">
                  <thead className="bg-zinc-900 shadow-[0_1px_0_0_#27272a] text-zinc-400">
                    <tr>
                      <th className="px-6 py-4 font-medium">Kode</th>
                      <th className="px-6 py-4 font-medium">Rabatt</th>
                      <th className="px-6 py-4 font-medium">Brukt / Maks</th>
                      <th className="px-6 py-4 font-medium">Utløper</th>
                      <th className="px-6 py-4 font-medium">Status</th>
                      <th className="px-6 py-4 font-medium text-right">Handlinger</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/50">
                    {codes.map(c => (
                      <tr key={c.id} className="hover:bg-zinc-800/30 transition-colors">
                        <td className="px-6 py-4 font-medium text-white font-mono">{c.code}</td>
                        <td className="px-6 py-4">
                          <span className="bg-white/[0.08] text-zinc-200 border border-white/[0.12] px-2 py-1 rounded text-xs font-semibold tabular-nums">
                            {c.type === 'percentage' ? `${c.discount}%` : c.type === 'fixed_per_person' ? `${c.discount} NOK/pers` : `${c.discount} NOK`}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-zinc-400 tabular-nums">
                          {c.usageCount} {c.usageLimit ? `/ ${c.usageLimit}` : ' / ∞'}
                        </td>
                        <td className="px-6 py-4 text-zinc-400 tabular-nums">
                          {c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('no-NO') : 'Aldri'}
                        </td>
                        <td className="px-6 py-4">
                           <button onClick={() => toggleActive(c.id, c.active)} className={`apple-press px-2.5 py-1 rounded-full text-xs font-medium ${c.active ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30" : "bg-zinc-800 text-zinc-400"}`}>
                              {c.active ? "Aktiv" : "Deaktivert"}
                           </button>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <button onClick={() => handleOpenEdit(c)} className="apple-press text-zinc-400 hover:text-white mx-2 p-1.5 rounded-lg hover:bg-white/[0.08]"><Edit2 className="w-4 h-4" /></button>
                          <button onClick={() => handleDelete(c.id)} className="apple-press text-zinc-400 hover:text-red-400 p-1.5 rounded-lg hover:bg-red-500/10"><Trash2 className="w-4 h-4" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
