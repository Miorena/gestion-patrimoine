import {
  Component,
  DestroyRef,
  ElementRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import * as L from 'leaflet';
import { createMap, pin } from '../leaflet-utils';
import { Position } from '../map.models';
import { MapService } from '../map.service';

// Aperçu de la position d'un bien immobilier dans sa fiche : petite carte figée, sans coordonnées ni valeur au m²
@Component({
  selector: 'app-asset-map-preview',
  templateUrl: './asset-map-preview.html',
})
export class AssetMapPreview {
  private readonly mapService = inject(MapService);

  readonly assetId = input.required<number>();
  readonly canManage = input(false); // peut placer le bien : le bouton propose alors « Placer sur la carte »
  readonly openMap = output<void>(); // la fiche bascule sur l'onglet « Cartographie »

  private readonly mapElement = viewChild<ElementRef<HTMLElement>>('map');
  private map?: L.Map;
  private marker?: L.Marker;

  // undefined : chargement en cours ; null : bien pas encore placé
  protected readonly position = signal<Position | null | undefined>(undefined);

  constructor() {
    // Changement de bien : on recharge sa position
    effect(() => {
      const id = this.assetId();
      untracked(() => {
        this.position.set(undefined);
        this.mapService.position(id).subscribe({
          next: (position) => {
            if (this.assetId() === id) this.position.set(position);
          },
          error: () => {
            if (this.assetId() === id) this.position.set(null);
          },
        });
      });
    });

    // Dessine ou met à jour la carte quand la position ou l'élément change
    effect(() => {
      const position = this.position();
      const element = this.mapElement();
      untracked(() => this.draw(position, element?.nativeElement));
    });

    inject(DestroyRef).onDestroy(() => this.map?.remove());
  }

  private draw(position: Position | null | undefined, node: HTMLElement | undefined) {
    if (!position || !node) {
      this.map?.remove();
      this.map = undefined;
      return;
    }
    // L'élément a été recréé par le gabarit : l'ancienne carte n'est plus attachée
    if (this.map && this.map.getContainer() !== node) {
      this.map.remove();
      this.map = undefined;
    }
    const center: [number, number] = [position.latitude, position.longitude];
    if (!this.map) {
      this.map = createMap(node, center, 16);
      // Aperçu figé : ni déplacement, ni zoom, ni boutons
      this.map.zoomControl.remove();
      this.map.dragging.disable();
      this.map.touchZoom.disable();
      this.map.doubleClickZoom.disable();
      this.map.scrollWheelZoom.disable();
      this.map.boxZoom.disable();
      this.map.keyboard.disable();
    } else {
      this.map.setView(center, 16);
    }
    this.marker?.remove();
    this.marker = L.marker(center, { icon: pin(), interactive: false }).addTo(this.map);
  }
}
