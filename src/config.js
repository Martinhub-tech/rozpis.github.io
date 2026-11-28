/*
 * Nastavení online verze aplikace (ukládání na Google Disk).
 *
 * googleClientId: „ID klienta OAuth“ z Google Cloud Console (typ Webová aplikace),
 *   viz README → „Online verze a Google Disk“. Není to heslo – je vázané na adresu,
 *   ze které aplikace běží (https://martinhub-tech.github.io), takže může být veřejné.
 *   Prázdné = tlačítko Google Disku se nezobrazí (aplikace funguje jen v prohlížeči).
 * googleApiKey: „klíč API“ z Google Cloud Console pro výběr souboru sdíleného jiným
 *   účtem (Google Picker API), viz README → „Sdílení s kolegy“. Také není tajný – omezte ho
 *   v Cloud Console na adresu aplikace a Google Picker API. Prázdné = sdílení se nenabízí.
 * onlineUrl: adresa online verze (zobrazí se v aplikaci otevřené ze souboru).
 */
(function (root) {
  'use strict';
  root.ROZPIS_CONFIG = Object.assign({
    googleClientId: '674730267302-aqlnlshd57t1q4kho23nupceivc6jrus.apps.googleusercontent.com',
    googleApiKey: 'AIzaSyCFncGc5WXB0j7KbfLu6m1fdgz4SYWd0cA',
    onlineUrl: 'https://martinhub-tech.github.io/rozpis.github.io/',
    driveFileName: 'Rozpis – data.json',
  }, root.ROZPIS_CONFIG || {}); // (testy mohou hodnoty nastavit předem)
})(typeof globalThis !== 'undefined' ? globalThis : this);
