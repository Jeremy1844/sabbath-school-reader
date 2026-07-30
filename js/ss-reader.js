timeout = null;

var userAgent = window.navigator.userAgent.toLowerCase(),
    iOS = /iphone|ipod|macintosh|ipad/.test(userAgent);

$(function(){
  window.ssReader = Class({
    $singleton: true,

    init: function() {
      rangy.init();

      this.highlighter = rangy.createHighlighter();

      this.appliers = {
        "orange": rangy.createClassApplier("highlight_orange", {
          ignoreWhiteSpace: true,
          tagNames: ["span", "a"]
        }),

        "yellow": rangy.createClassApplier("highlight_yellow", {
          ignoreWhiteSpace: true,
          tagNames: ["span", "a"]
        }),

        "green": rangy.createClassApplier("highlight_green", {
          ignoreWhiteSpace: true,
          tagNames: ["span", "a"]
        }),

        "blue": rangy.createClassApplier("highlight_blue", {
          ignoreWhiteSpace: true,
          tagNames: ["span", "a"]
        }),

        "underline": rangy.createClassApplier("highlight_underline", {
          ignoreWhiteSpace: true,
          tagNames: ["span", "a"]
        })
      };

      this.highlighter.addClassApplier(this.appliers["orange"]);
      this.highlighter.addClassApplier(this.appliers["yellow"]);
      this.highlighter.addClassApplier(this.appliers["green"]);
      this.highlighter.addClassApplier(this.appliers["blue"]);
      this.highlighter.addClassApplier(this.appliers["underline"]);
    },

    setFontAndada: function(){
      this.setFont("andada");
    },

    setFontLato: function(){
      this.setFont("lato");
    },

    setFontPtSerif: function(){
      this.setFont("pt-serif");
    },

    setFontPtSans: function(){
      this.setFont("pt-sans");
    },

    base64encode: function(str){
      return btoa(unescape(encodeURIComponent(str)));
    },

    base64decode: function(str){
      return decodeURIComponent(escape(atob(str)));
    },

    clearSelection: function(){
      if (window.getSelection) {
        if (window.getSelection().empty) {  // Chrome
          window.getSelection().empty();
        } else if (window.getSelection().removeAllRanges) {  // Firefox
          window.getSelection().removeAllRanges();
        }
      } else if (document.selection) {  // IE?
        document.selection.empty();
      }
    },

    // Public methods

    setFont: function(fontName){
      $("#ss-wrapper-font").removeClass().addClass("ss-wrapper-"+fontName);
    },

    setSize: function(size){
      $("#ss-wrapper-size").removeClass().addClass("ss-wrapper-"+size);
    },

    setTheme: function(theme){
      $("body, #ss-wrapper-theme").removeClass().addClass("ss-wrapper-"+theme);
    },

    setComment: function(comment, inputId){
      $("#"+inputId).val(ssReader.base64decode(comment));
      $("#"+inputId).trigger("input", ["true"]);
    },

    highlightSelection: function(color, highlightId){
      try {
        if (highlightId !== undefined) {
          for (var i = 0; i < this.highlighter.highlights.length; i++){
            var highlight = this.highlighter.highlights[i];
            if (highlight.id == highlightId){
              highlight.unapply();
              highlight.classApplier = this.appliers[color];
              highlight.apply();
              break;
            }
          }
        } else {
          this.highlighter.highlightSelection("highlight_" + color);
          this.clearSelection();
        }
        SSBridge.onReceiveHighlights(this.getHighlights());
      } catch(err){}
    },

    unHighlightSelection: function(highlightId){
      try {
        if (highlightId !== undefined) {
          for (var i = 0; i < this.highlighter.highlights.length; i++){
            var highlight = this.highlighter.highlights[i];
            if (highlight.id == highlightId){
              var highlightsToRemove = [];
              highlightsToRemove.push(highlight);
              this.highlighter.removeHighlights(highlightsToRemove);
              break;
            }
          }
        } else {
          this.highlighter.unhighlightSelection();
        }
        SSBridge.onReceiveHighlights(this.getHighlights());
      } catch(err){}
    },

    getHighlights: function(){
      try {
        return this.highlighter.serialize();
      } catch(err){}
    },

    validateSerializedHighlights: function(serializedHighlight, appliersByClassName){
      if (typeof serializedHighlight !== "string") {
        throw new Error("Serialized highlights are invalid");
      }

      var records = serializedHighlight.split("|");
      if (records.shift() !== "type:textContent") {
        throw new Error("Serialized highlights are invalid");
      }

      for (var i = 0; i < records.length; i++) {
        var fields = records[i].split("$");
        if (fields.length < 4) {
          throw new Error("Serialized highlights are invalid");
        }

        var numbers = [fields[0], fields[1], fields[2]];
        for (var j = 0; j < numbers.length; j++) {
          if (!/^\d+$/.test(numbers[j])) {
            throw new Error("Serialized highlights are invalid");
          }
          numbers[j] = Number(numbers[j]);
          if (numbers[j] > 9007199254740991) {
            throw new Error("Serialized highlights are invalid");
          }
        }

        var start = numbers[0];
        var end = numbers[1];
        if (start >= end || !appliersByClassName[fields[3]]) {
          throw new Error("Serialized highlights are invalid");
        }

        var containerElementId = fields[4] || null;
        var container = containerElementId ?
          document.getElementById(containerElementId) : document.body;
        if (!container || typeof container.textContent !== "string" ||
            end > container.textContent.length) {
          throw new Error("Serialized highlights are invalid");
        }
      }
    },

    stageHighlights: function(serializedHighlight){
      var stagedHighlighter = rangy.createHighlighter();
      var appliersByClassName = {};

      for (var color in this.appliers) {
        if (!this.appliers.hasOwnProperty(color)) {
          continue;
        }

        var applier = this.appliers[color];
        appliersByClassName[applier.className] = applier;
        stagedHighlighter.addClassApplier({
          className: applier.className,
          applyToRange: function(){},
          undoToRange: function(){},
          getElementsWithClassIntersectingRange: function(){
            return [];
          }
        });
      }

      this.validateSerializedHighlights(serializedHighlight, appliersByClassName);
      stagedHighlighter.deserialize(serializedHighlight);

      for (var i = 0; i < stagedHighlighter.highlights.length; i++) {
        var highlight = stagedHighlighter.highlights[i];
        var realApplier = appliersByClassName[highlight.classApplier.className];

        if (!realApplier) {
          throw new Error("Unsupported highlight class");
        }

        highlight.classApplier = realApplier;
        highlight.applied = false;
      }

      return stagedHighlighter.highlights;
    },

    replaceHighlights: function(stagedHighlights){
      var attemptedHighlights = [];

      this.highlighter.removeAllHighlights();

      try {
        for (var i = 0; i < stagedHighlights.length; i++) {
          attemptedHighlights.push(stagedHighlights[i]);
          stagedHighlights[i].apply();
        }
        this.highlighter.highlights = stagedHighlights;
      } catch(err) {
        for (var j = attemptedHighlights.length - 1; j >= 0; j--) {
          try {
            attemptedHighlights[j].unapply();
          } catch(rollbackErr){}
        }
        this.highlighter.highlights = [];
        throw err;
      }
    },

    setHighlights: function(serializedHighlight){
      var previousHighlights = this.getHighlights();

      try {
        var stagedHighlights = this.stageHighlights(serializedHighlight);
        this.replaceHighlights(stagedHighlights);
        return true;
      } catch(err){
        if (typeof previousHighlights === "string") {
          try {
            var rollbackHighlights = this.stageHighlights(previousHighlights);
            this.replaceHighlights(rollbackHighlights);
          } catch(rollbackErr){}
        }
        return false;
      }
    },

    copy: function(){
      SSBridge.onCopy(window.getSelection().toString());
      this.clearSelection();
    },

    share: function(){
      SSBridge.onShare(window.getSelection().toString());
      this.clearSelection();
    },

    search: function(){
      SSBridge.onSearch(window.getSelection().toString());
      this.clearSelection();
    }
  });

  if (iOS){
    window.SSBridge = Class({
      $singleton: true,
      urlBase: "sabbath-school://ss",

      request: function(data){
        window.location = this.urlBase + data;
      },

      onReady: function(){
        this.request("?ready=true");
      },

      onReceiveHighlights: function(highlights){
        this.request("?highlights=" + highlights);
      },

      onVerseClick: function(verse){
        this.request("?verse=" + verse);
      },

      onCommentsClick: function(comments, elementId){
        this.request("?comment=" + comments + "&elementId=" + elementId);
      },

      onHighlightClicked: function(highlightId){
        this.request("?highlightId=" + highlightId);
      },

      onCopy: function(text){
        this.request("?copy=" + text);
      },

      onShare: function(text){
        this.request("?share=" + text);
      },

      onSearch: function(text){
        this.request("?search=" + text);
      },

      focusin: function(){},
      focusout: function(){}
    });
    SSBridge.onReady();
  }

  if(typeof ssReader !== "undefined"){
    ssReader.init();
  }

  $(".verse").click(function(){
    SSBridge.onVerseClick(ssReader.base64encode($(this).attr("verse")));
  });

  $("div.ss-donation-appeal-title").click(function (){
    var content = $(this).parent().find(".ss-donation-appeal-text")

    if (content.is(":visible")) {
      $(this).removeClass("ss-donation-appeal-title-expanded");
      content.hide();
    } else {
      $(this).addClass("ss-donation-appeal-title-expanded");
      content.show();
    }
  });

  $(document).on('click', 'span.highlight_blue, span.highlight_orange, span.highlight_yellow, span.highlight_green, span.highlight_underline', function(){
    var selectedHighlight = ssReader.highlighter.getHighlightForElement(this);
    SSBridge.onHighlightClicked(parseInt(selectedHighlight.id));
  });

  $("code").each(function(i){
    var textarea = $("<textarea class='textarea'/>").attr("id", "input-"+i).on("input propertychange", function(event, isInit) {
      $(this).css({'height': 'auto', 'overflow-y': 'hidden'}).height(this.scrollHeight);
      $(this).next().css({'height': 'auto', 'overflow-y': 'hidden'}).height(this.scrollHeight);

      if (!isInit) {
        var that = this;
        if (timeout !== null) {
          clearTimeout(timeout);
        }
        timeout = setTimeout(function () {
          SSBridge.onCommentsClick(
              ssReader.base64encode($(that).val()),
              $(that).attr("id")
          );
        }, 1000);
      }
    }).focusin(function(){
      SSBridge.focusin();
    }).focusout(function(){
      SSBridge.focusout();
    });
    var border = $("<div class='textarea-border' />");
    var container = $("<div class='textarea-container' />");

    $(textarea).appendTo(container);
    $(border).appendTo(container);

    $(this).after(container);
  });
});
